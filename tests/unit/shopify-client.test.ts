import { describe, expect, it, vi } from "vitest";
import {
  executeShopifyGraphql,
  ShopifyGraphqlError,
} from "../../app/services/shopify/client.server";

describe("executeShopifyGraphql", () => {
  it("retries transient HTTP 429 and GraphQL THROTTLED errors with exponential backoff", async () => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    const graphql = vi
      .fn()
      .mockResolvedValueOnce(
        new Response("Too Many Requests", { status: 429, headers: { "Retry-After": "1" } }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            errors: [{ message: "Throttled", extensions: { code: "THROTTLED" } }],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { shop: { name: "FeedPilot Store" } } }), {
          status: 200,
        }),
      );

    const result = await executeShopifyGraphql<{ shop: { name: string } }>(
      { graphql },
      "{ shop { name } }",
      undefined,
      { maxRetries: 3, baseDelayMs: 10, sleep },
    );

    expect(result.data.shop.name).toBe("FeedPilot Store");
    expect(graphql).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it("rethrows auth/redirect Response errors without swallowing them", async () => {
    const graphql = vi.fn().mockRejectedValueOnce(new Response(null, { status: 401 }));

    await expect(
      executeShopifyGraphql({ graphql }, "{ shop { name } }", undefined, {
        maxRetries: 2,
        baseDelayMs: 0,
      }),
    ).rejects.toBeInstanceOf(Response);
    expect(graphql).toHaveBeenCalledTimes(1);
  });

  it("throws ShopifyGraphqlError for non-retryable GraphQL errors", async () => {
    const graphql = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ errors: [{ message: "Access denied" }] }), { status: 200 }),
      );

    await expect(
      executeShopifyGraphql({ graphql }, "{ shop { name } }", undefined, {
        maxRetries: 2,
        baseDelayMs: 0,
      }),
    ).rejects.toBeInstanceOf(ShopifyGraphqlError);
  });
});
