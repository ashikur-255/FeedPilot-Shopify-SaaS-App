import { beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock, getEntitlementsMock, auditSingleProductMock } = vi.hoisted(() => ({
  getEntitlementsMock: vi.fn(),
  auditSingleProductMock: vi.fn(),
  prismaMock: {
    product: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    productVariant: {
      update: vi.fn(),
    },
    auditHistory: {
      create: vi.fn(),
    },
    bulkOperation: {
      create: vi.fn(),
      update: vi.fn(),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prismaMock)),
  },
}));

vi.mock("../../app/db.server", () => ({ default: prismaMock }));
vi.mock("../../app/services/billing/plans.server", () => ({
  getShopPlanEntitlements: getEntitlementsMock,
}));
vi.mock("../../app/services/audit/runner.server", () => ({
  auditSingleProduct: auditSingleProductMock,
}));

import {
  applySingleProductEdit,
  executeBulkProductFix,
  previewBulkProductFix,
} from "../../app/services/bulk-fix/bulk-fix.server";

describe("Bulk Fix and Safe Edit integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("enforces shopId tenant filtering and builds accurate previews", async () => {
    prismaMock.product.findMany.mockResolvedValueOnce([
      {
        id: "prod_1",
        title: "Classic Hoodie",
        seoTitle: "",
        seoDescription: "",
        descriptionText: "Warm cotton fleece hoodie",
        vendor: "",
        productType: "",
        variants: [],
      },
    ]);

    const previews = await previewBulkProductFix("shop_1", {
      productIds: ["prod_1"],
      operation: "SET_SEO_TITLE_FROM_TITLE",
      value: "ShopBrand",
    });

    expect(prismaMock.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ shopId: "shop_1" }),
      }),
    );
    expect(previews[0]?.proposedValue).toBe("Classic Hoodie - ShopBrand");
    expect(previews[0]?.willChange).toBe(true);
  });

  it("blocks bulk edits on FREE plan", async () => {
    getEntitlementsMock.mockResolvedValueOnce({ allowBulkFix: false });
    const admin = { graphql: vi.fn() };

    await expect(
      executeBulkProductFix(
        "shop_1",
        { productIds: ["prod_1"], operation: "SET_VENDOR", value: "Nike" },
        admin,
      ),
    ).rejects.toThrow(/requires a Pro or Business plan/);
    expect(admin.graphql).not.toHaveBeenCalled();
  });

  it("applies single product edit via GraphQL, records AuditHistory, and re-audits", async () => {
    prismaMock.product.findFirst.mockResolvedValueOnce({
      id: "prod_1",
      shopId: "shop_1",
      shopifyProductId: "gid://shopify/Product/1",
      title: "Classic Hoodie",
      handle: "classic-hoodie",
      vendor: "",
      productType: "Apparel",
      seoTitle: "",
      seoDescription: "",
      variants: [],
    });

    const graphql = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            productUpdate: {
              product: { id: "gid://shopify/Product/1" },
              userErrors: [],
            },
          },
        }),
        { status: 200 },
      ),
    );

    const result = await applySingleProductEdit(
      "shop_1",
      {
        productId: "prod_1",
        vendor: "TrailCraft",
        seoTitle: "Classic Hoodie | TrailCraft",
      },
      { graphql },
    );

    expect(result.updated).toBe(true);
    expect(graphql).toHaveBeenCalledTimes(1);
    expect(prismaMock.auditHistory.create).toHaveBeenCalledTimes(2);
    expect(auditSingleProductMock).toHaveBeenCalledWith("shop_1", "prod_1", "MANUAL");
  });
});
