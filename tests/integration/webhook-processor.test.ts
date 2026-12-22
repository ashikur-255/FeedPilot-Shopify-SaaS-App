import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  webhookAuthMock,
  unauthenticatedAdminMock,
  markShopUninstalledMock,
  redactShopDataMock,
  webhookEventStore,
  prismaMock,
} = vi.hoisted(() => {
  const webhookEventStore = new Map<string, Record<string, unknown>>();
  return {
    webhookAuthMock: vi.fn(),
    unauthenticatedAdminMock: vi.fn(),
    markShopUninstalledMock: vi.fn(),
    redactShopDataMock: vi.fn(),
    webhookEventStore,
    prismaMock: {
      shop: {
        findUnique: vi.fn(),
      },
      product: {
        findFirst: vi.fn(),
        update: vi.fn(),
      },
      auditIssue: {
        updateMany: vi.fn(),
      },
      auditHistory: {
        create: vi.fn(),
      },
      webhookEvent: {
        findUnique: vi.fn(
          async ({ where }: { where: { webhookId: string } }) =>
            webhookEventStore.get(where.webhookId) ?? null,
        ),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const row = { id: `evt_${webhookEventStore.size + 1}`, ...data };
          webhookEventStore.set(String(data.webhookId), row);
          return row;
        }),
        update: vi.fn(
          async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
            for (const [key, val] of webhookEventStore.entries()) {
              if (val.id === where.id) {
                const updated = { ...val, ...data };
                webhookEventStore.set(key, updated);
                return updated;
              }
            }
            return null;
          },
        ),
      },
      $transaction: vi.fn(async (ops: Array<Promise<unknown>>) => Promise.all(ops)),
    },
  };
});

vi.mock("../../app/db.server", () => ({ default: prismaMock }));
vi.mock("../../app/shopify.server", () => ({
  authenticate: { webhook: webhookAuthMock },
  unauthenticated: { admin: unauthenticatedAdminMock },
}));
vi.mock("../../app/repositories/shop.repository.server", () => ({
  markShopUninstalled: markShopUninstalledMock,
  redactShopData: redactShopDataMock,
}));

import { processShopifyWebhook } from "../../app/services/webhooks/processor.server";

describe("processShopifyWebhook integration", () => {
  beforeEach(() => {
    webhookEventStore.clear();
    vi.clearAllMocks();
  });

  it("handles duplicate deliveries idempotently using X-Shopify-Webhook-Id", async () => {
    prismaMock.shop.findUnique.mockResolvedValue({
      id: "shop_1",
      shopDomain: "demo.myshopify.com",
    });
    webhookAuthMock.mockResolvedValue({
      shop: "demo.myshopify.com",
      topic: "CUSTOMERS_REDACT",
      payload: { customer: { id: 42 } },
    });

    const req1 = new Request("https://app.example.com/webhooks/customers/redact", {
      method: "POST",
      headers: { "X-Shopify-Webhook-Id": "wh_dedup_1" },
    });
    const res1 = await processShopifyWebhook(req1);
    expect(res1.status).toBe(200);
    expect(prismaMock.webhookEvent.create).toHaveBeenCalledTimes(1);

    const req2 = new Request("https://app.example.com/webhooks/customers/redact", {
      method: "POST",
      headers: { "X-Shopify-Webhook-Id": "wh_dedup_1" },
    });
    const res2 = await processShopifyWebhook(req2);
    expect(res2.status).toBe(200);
    expect(prismaMock.webhookEvent.create).toHaveBeenCalledTimes(1);
  });

  it("executes markShopUninstalled on app/uninstalled and redactShopData on shop/redact", async () => {
    prismaMock.shop.findUnique.mockResolvedValue({
      id: "shop_1",
      shopDomain: "demo.myshopify.com",
    });

    webhookAuthMock.mockResolvedValueOnce({
      shop: "demo.myshopify.com",
      topic: "APP_UNINSTALLED",
      payload: {},
    });
    await processShopifyWebhook(
      new Request("https://app.example.com/webhooks/app/uninstalled", {
        method: "POST",
        headers: { "X-Shopify-Webhook-Id": "wh_uninst_1" },
      }),
    );
    expect(markShopUninstalledMock).toHaveBeenCalledWith("demo.myshopify.com");

    webhookAuthMock.mockResolvedValueOnce({
      shop: "demo.myshopify.com",
      topic: "SHOP_REDACT",
      payload: { shop_domain: "demo.myshopify.com" },
    });
    await processShopifyWebhook(
      new Request("https://app.example.com/webhooks/shop/redact", {
        method: "POST",
        headers: { "X-Shopify-Webhook-Id": "wh_redact_1" },
      }),
    );
    expect(redactShopDataMock).toHaveBeenCalledWith("demo.myshopify.com");
  });
});
