import { authenticate } from "../../shopify.server";

export interface WebhookHandlerOptions {
  category?: "catalog" | "compliance" | "lifecycle";
}

/**
 * Verifies Shopify webhook HMAC signature and logs non-sensitive metadata.
 * Phase 8 will expand this pipeline with idempotent WebhookEvent persistence and async processing.
 */
export async function handleAuthenticatedWebhook(
  request: Request,
  options: WebhookHandlerOptions = {},
): Promise<Response> {
  const { shop, topic } = await authenticate.webhook(request);
  const category = options.category ?? "catalog";

  console.info(`[webhook:${category}] Verified ${topic} for ${shop}`);

  return new Response(null, { status: 200 });
}
