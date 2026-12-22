import { describe, expect, it, vi } from "vitest";

const { webhookMock, sessionUpdateMock } = vi.hoisted(() => ({
  webhookMock: vi.fn(),
  sessionUpdateMock: vi.fn(),
}));

vi.mock("../../app/shopify.server", () => ({
  authenticate: {
    webhook: webhookMock,
  },
}));

vi.mock("../../app/db.server", () => ({
  default: {
    session: {
      update: sessionUpdateMock,
    },
  },
}));

import { action as scopesUpdateAction } from "../../app/routes/webhooks.app.scopes_update";
import { handleAuthenticatedWebhook } from "../../app/services/webhooks/handler.server";

describe("handleAuthenticatedWebhook", () => {
  it("authenticates webhook HMAC and returns 200 without logging raw payload", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    webhookMock.mockResolvedValueOnce({
      shop: "demo-store.myshopify.com",
      topic: "PRODUCTS_UPDATE",
      payload: { secretToken: "should-not-log" },
    });

    const request = new Request("https://example.com/webhooks/products/update", {
      method: "POST",
    });
    const response = await handleAuthenticatedWebhook(request, { category: "catalog" });

    expect(webhookMock).toHaveBeenCalledWith(request);
    expect(response.status).toBe(200);
    expect(infoSpy).toHaveBeenCalledWith(
      "[webhook:catalog] Verified PRODUCTS_UPDATE for demo-store.myshopify.com",
    );
    expect(infoSpy.mock.calls.flat().join(" ")).not.toContain("should-not-log");
    infoSpy.mockRestore();
  });

  it("propagates authentication rejection when HMAC verification fails", async () => {
    webhookMock.mockRejectedValueOnce(new Response("Unauthorized", { status: 401 }));

    const request = new Request("https://example.com/webhooks/shop/redact", {
      method: "POST",
    });

    await expect(
      handleAuthenticatedWebhook(request, { category: "compliance" }),
    ).rejects.toBeInstanceOf(Response);
  });
});

describe("webhooks.app.scopes_update", () => {
  it("validates payload safely without crashing when payload.current is missing", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    sessionUpdateMock.mockClear();
    webhookMock.mockResolvedValueOnce({
      shop: "demo-store.myshopify.com",
      topic: "APP_SCOPES_UPDATE",
      session: { id: "offline_demo" },
      payload: { current: "not-an-array" },
    });

    const request = new Request("https://example.com/webhooks/app/scopes_update", {
      method: "POST",
    });
    const response = await scopesUpdateAction({ request, params: {}, context: {} } as never);

    expect(response.status).toBe(200);
    expect(sessionUpdateMock).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it("updates session scope when payload.current is a valid string array", async () => {
    sessionUpdateMock.mockClear();
    webhookMock.mockResolvedValueOnce({
      shop: "demo-store.myshopify.com",
      topic: "APP_SCOPES_UPDATE",
      session: { id: "offline_demo" },
      payload: { current: ["read_products", "write_products"] },
    });

    const request = new Request("https://example.com/webhooks/app/scopes_update", {
      method: "POST",
    });
    const response = await scopesUpdateAction({ request, params: {}, context: {} } as never);

    expect(response.status).toBe(200);
    expect(sessionUpdateMock).toHaveBeenCalledWith({
      where: { id: "offline_demo" },
      data: { scope: "read_products,write_products" },
    });
  });
});
