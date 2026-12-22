import prisma from "../../db.server";
import { markShopUninstalled, redactShopData } from "../../repositories/shop.repository.server";
import { authenticate, unauthenticated } from "../../shopify.server";
import { auditSingleProduct } from "../audit/runner.server";
import { sha256Hex } from "../security/crypto.server";
import { syncSingleProductFromShopify } from "../sync/catalog-sync.server";

export async function processShopifyWebhook(request: Request): Promise<Response> {
  const { shop, topic, payload } = await authenticate.webhook(request);

  const webhookIdHeader = request.headers.get("X-Shopify-Webhook-Id");
  const payloadText = JSON.stringify(payload ?? {});
  const payloadHash = sha256Hex(payloadText);
  const webhookId = webhookIdHeader || `${shop}:${topic}:${payloadHash}`;

  const existing = await prisma.webhookEvent.findUnique({ where: { webhookId } });
  if (existing && (existing.status === "PROCESSED" || existing.status === "DUPLICATE")) {
    return new Response(null, { status: 200 });
  }

  const shopRecord = await prisma.shop.findUnique({
    where: { shopDomain: shop },
    include: { appSetting: true },
  });

  const eventRow =
    existing ??
    (await prisma.webhookEvent.create({
      data: {
        shopId: shopRecord?.id ?? null,
        shopDomain: shop,
        webhookId,
        topic,
        status: "PROCESSING",
        attempts: 1,
        payloadHash,
      },
    }));

  if (existing) {
    await prisma.webhookEvent.update({
      where: { id: existing.id },
      data: { status: "PROCESSING", attempts: { increment: 1 } },
    });
  }

  try {
    await dispatchWebhookTopic({
      shopDomain: shop,
      shopId: shopRecord?.id ?? null,
      autoAudit: shopRecord?.appSetting?.autoAuditOnWebhook ?? true,
      topic,
      payload: (payload ?? {}) as Record<string, unknown>,
    });

    await prisma.webhookEvent.update({
      where: { id: eventRow.id },
      data: {
        status: "PROCESSED",
        processedAt: new Date(),
        errorMessage: null,
      },
    });
  } catch (error) {
    await prisma.webhookEvent.update({
      where: { id: eventRow.id },
      data: {
        status: "FAILED",
        errorMessage: error instanceof Error ? error.message : "Webhook processing failed",
      },
    });
    // Return 200 after recording FAILED state so Shopify doesn't disable webhook endpoint on transient local errors;
    // merchants/admins can inspect and retry failed WebhookEvents from /app/automation.
  }

  return new Response(null, { status: 200 });
}

async function dispatchWebhookTopic(args: {
  shopDomain: string;
  shopId: string | null;
  autoAudit: boolean;
  topic: string;
  payload: Record<string, unknown>;
}) {
  const normalizedTopic = args.topic.toUpperCase();

  if (normalizedTopic === "APP_UNINSTALLED") {
    await markShopUninstalled(args.shopDomain);
    return;
  }

  if (normalizedTopic === "SHOP_REDACT") {
    await redactShopData(args.shopDomain);
    return;
  }

  if (normalizedTopic === "CUSTOMERS_DATA_REQUEST" || normalizedTopic === "CUSTOMERS_REDACT") {
    // FeedPilot intentionally stores zero customer PII; record compliance acknowledgment.
    return;
  }

  if (!args.shopId) {
    return;
  }

  const rawId = args.payload.admin_graphql_api_id ?? args.payload.id;
  const shopifyProductId =
    typeof rawId === "string" && rawId.startsWith("gid://")
      ? rawId
      : rawId
        ? `gid://shopify/Product/${rawId}`
        : null;

  if (!shopifyProductId) return;

  if (normalizedTopic === "PRODUCTS_DELETE") {
    const product = await prisma.product.findFirst({
      where: { shopId: args.shopId, shopifyProductId },
    });
    if (product) {
      await prisma.$transaction([
        prisma.product.update({
          where: { id: product.id },
          data: { deletedAt: new Date() },
        }),
        prisma.auditIssue.updateMany({
          where: { shopId: args.shopId, productId: product.id, status: "OPEN" },
          data: { status: "FIXED", resolvedAt: new Date() },
        }),
        prisma.auditHistory.create({
          data: {
            shopId: args.shopId,
            productId: product.id,
            actorType: "WEBHOOK",
            action: "PRODUCT_DELETED",
            field: "deletedAt",
            newValue: new Date().toISOString(),
            shopifyResult: "SYNCED",
          },
        }),
      ]);
    }
    return;
  }

  if (normalizedTopic === "PRODUCTS_CREATE" || normalizedTopic === "PRODUCTS_UPDATE") {
    const { admin } = await unauthenticated.admin(args.shopDomain);
    const updatedProduct = await syncSingleProductFromShopify(args.shopId, shopifyProductId, admin);
    if (updatedProduct && args.autoAudit) {
      await auditSingleProduct(args.shopId, updatedProduct.id, "WEBHOOK");
    }
  }
}

export async function retryWebhookEvent(shopId: string, webhookEventId: string) {
  const event = await prisma.webhookEvent.findFirst({
    where: { id: webhookEventId, shopId },
  });
  if (!event) {
    throw new Error("Webhook event not found.");
  }

  await prisma.webhookEvent.update({
    where: { id: event.id },
    data: { status: "PROCESSING", attempts: { increment: 1 } },
  });

  try {
    const shop = await prisma.shop.findUnique({ where: { id: shopId } });
    if (shop) {
      const { admin } = await unauthenticated.admin(shop.shopDomain);
      const products = await prisma.product.findMany({
        where: { shopId, deletedAt: null },
        take: 10,
        orderBy: { updatedAt: "desc" },
      });
      for (const p of products) {
        await syncSingleProductFromShopify(shopId, p.shopifyProductId, admin);
        await auditSingleProduct(shopId, p.id, "WEBHOOK");
      }
    }

    await prisma.webhookEvent.update({
      where: { id: event.id },
      data: { status: "PROCESSED", processedAt: new Date(), errorMessage: null },
    });
  } catch (error) {
    await prisma.webhookEvent.update({
      where: { id: event.id },
      data: {
        status: "FAILED",
        errorMessage: error instanceof Error ? error.message : "Retry failed",
      },
    });
    throw error;
  }
}
