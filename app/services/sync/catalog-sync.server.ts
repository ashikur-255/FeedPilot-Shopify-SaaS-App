import type { Prisma } from "@prisma/client";
import prisma from "../../db.server";
import { updateShopMetadata } from "../../repositories/shop.repository.server";
import { executeShopifyGraphql, type AdminGraphqlClient } from "../shopify/client.server";
import { BULK_OPERATION_RUN_QUERY_MUTATION } from "../shopify/mutations.server";
import {
  CURRENT_BULK_OPERATION_QUERY,
  PRODUCTS_SYNC_QUERY,
  SHOP_STORE_HEALTH_QUERY,
  SINGLE_PRODUCT_QUERY,
  type ProductsSyncQueryResult,
  type ShopifyProductNode,
  type ShopStoreHealthQueryResult,
  type SingleProductQueryResult,
} from "../shopify/queries.server";
import { parseShopifyBulkProductsJsonl } from "./bulk-jsonl.server";

export function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
}

export async function upsertNormalizedProduct(
  tx: Prisma.TransactionClient,
  shopId: string,
  currencyCode: string,
  node: ShopifyProductNode,
) {
  const descriptionHtml = node.descriptionHtml ?? "";
  const descriptionText = stripHtml(descriptionHtml);

  const product = await tx.product.upsert({
    where: {
      shopId_shopifyProductId: {
        shopId,
        shopifyProductId: node.id,
      },
    },
    update: {
      title: node.title,
      handle: node.handle ?? "",
      descriptionHtml,
      descriptionText,
      productType: node.productType ?? "",
      vendor: node.vendor ?? "",
      status: node.status ?? "ACTIVE",
      seoTitle: node.seo?.title ?? "",
      seoDescription: node.seo?.description ?? "",
      categoryGid: node.category?.id ?? null,
      categoryName: node.category?.fullName ?? node.category?.name ?? null,
      onlineStoreUrl: node.onlineStoreUrl ?? null,
      hasOnlyDefaultVariant: Boolean(node.hasOnlyDefaultVariant),
      totalInventory: node.totalInventory ?? 0,
      shopifyUpdatedAt: node.updatedAt ? new Date(node.updatedAt) : null,
      deletedAt: null,
    },
    create: {
      shopId,
      shopifyProductId: node.id,
      title: node.title,
      handle: node.handle ?? "",
      descriptionHtml,
      descriptionText,
      productType: node.productType ?? "",
      vendor: node.vendor ?? "",
      status: node.status ?? "ACTIVE",
      seoTitle: node.seo?.title ?? "",
      seoDescription: node.seo?.description ?? "",
      categoryGid: node.category?.id ?? null,
      categoryName: node.category?.fullName ?? node.category?.name ?? null,
      onlineStoreUrl: node.onlineStoreUrl ?? null,
      hasOnlyDefaultVariant: Boolean(node.hasOnlyDefaultVariant),
      totalInventory: node.totalInventory ?? 0,
      shopifyUpdatedAt: node.updatedAt ? new Date(node.updatedAt) : null,
    },
  });

  const incomingVariantIds = node.variants.edges.map((edge) => edge.node.id);
  await tx.productVariant.deleteMany({
    where: {
      shopId,
      productId: product.id,
      ...(incomingVariantIds.length > 0 ? { shopifyVariantId: { notIn: incomingVariantIds } } : {}),
    },
  });

  for (const [index, edge] of node.variants.edges.entries()) {
    const v = edge.node;
    const resolvedSku = v.sku ?? v.inventoryItem?.sku ?? "";
    await tx.productVariant.upsert({
      where: {
        shopId_shopifyVariantId: {
          shopId,
          shopifyVariantId: v.id,
        },
      },
      update: {
        productId: product.id,
        title: v.title ?? "Default Title",
        sku: resolvedSku,
        barcode: v.barcode ?? "",
        price: v.price ?? "0.00",
        compareAtPrice: v.compareAtPrice ?? null,
        currencyCode,
        inventoryItemId: v.inventoryItem?.id ?? null,
        inventoryQuantity: v.inventoryQuantity ?? 0,
        availableForSale: v.availableForSale,
        position: v.position ?? index + 1,
      },
      create: {
        shopId,
        productId: product.id,
        shopifyVariantId: v.id,
        title: v.title ?? "Default Title",
        sku: resolvedSku,
        barcode: v.barcode ?? "",
        price: v.price ?? "0.00",
        compareAtPrice: v.compareAtPrice ?? null,
        currencyCode,
        inventoryItemId: v.inventoryItem?.id ?? null,
        inventoryQuantity: v.inventoryQuantity ?? 0,
        availableForSale: v.availableForSale,
        position: v.position ?? index + 1,
      },
    });
  }

  const incomingImageIds = node.images.edges.map((edge) => edge.node.id);
  await tx.productImage.deleteMany({
    where: {
      shopId,
      productId: product.id,
      ...(incomingImageIds.length > 0 ? { shopifyImageId: { notIn: incomingImageIds } } : {}),
    },
  });

  for (const [index, edge] of node.images.edges.entries()) {
    const img = edge.node;
    await tx.productImage.upsert({
      where: {
        shopId_shopifyImageId: {
          shopId,
          shopifyImageId: img.id,
        },
      },
      update: {
        productId: product.id,
        url: img.url,
        altText: img.altText ?? "",
        width: img.width ?? null,
        height: img.height ?? null,
        position: index + 1,
      },
      create: {
        shopId,
        productId: product.id,
        shopifyImageId: img.id,
        url: img.url,
        altText: img.altText ?? "",
        width: img.width ?? null,
        height: img.height ?? null,
        position: index + 1,
      },
    });
  }

  return product;
}

export async function syncStoreHealthSnapshot(shopId: string, admin: AdminGraphqlClient) {
  const { data } = await executeShopifyGraphql<ShopStoreHealthQueryResult>(
    admin,
    SHOP_STORE_HEALTH_QUERY,
  );

  const deliveryProfiles = data.deliveryProfiles.edges.map(({ node }) => ({
    id: node.id,
    name: node.name,
    isDefault: node.default,
    zones: node.profileLocationGroups.flatMap((group) =>
      group.locationGroupZones.edges.map((zoneEdge) => ({
        name: zoneEdge.node.zone.name,
        methods: zoneEdge.node.methodDefinitions.edges.map((m) => ({
          id: m.node.id,
          name: m.node.name,
          active: m.node.active,
        })),
      })),
    ),
  }));

  const storeHealthPayload = {
    fetchedAt: new Date().toISOString(),
    policies: data.shop.shopPolicies.map((policy) => ({
      id: policy.id,
      type: policy.type,
      title: policy.title,
      url: policy.url,
      hasBody: policy.body.trim().length > 0,
      bodyLength: policy.body.trim().length,
    })),
    deliveryProfiles,
  };

  await updateShopMetadata(shopId, {
    name: data.shop.name,
    email: data.shop.email,
    currencyCode: data.shop.currencyCode,
    presentmentCurrencies: data.shop.enabledPresentmentCurrencies,
    primaryDomain: data.shop.primaryDomain?.url ?? null,
    storeHealthJson: storeHealthPayload as Prisma.InputJsonValue,
  });

  return {
    currencyCode: data.shop.currencyCode,
    storeHealthPayload,
  };
}

export interface CatalogSyncResult {
  syncedCount: number;
  softDeletedCount: number;
  currencyCode: string;
}

/**
 * Performs a cursor-paginated Shopify catalog sync with duplicate-job protection.
 */
export async function syncCatalogIncremental(
  shopId: string,
  admin: AdminGraphqlClient,
  options: { batchSize?: number; maxProducts?: number } = {},
): Promise<CatalogSyncResult> {
  const existingRunning = await prisma.bulkOperation.findFirst({
    where: {
      shopId,
      operationType: "SYNC_QUERY",
      status: { in: ["PENDING", "RUNNING"] },
      createdAt: { gt: new Date(Date.now() - 15 * 60 * 1000) },
    },
  });

  if (existingRunning) {
    throw new Error("A catalog sync job is already in progress for this store.");
  }

  const bulkJob = await prisma.bulkOperation.create({
    data: {
      shopId,
      operationType: "SYNC_QUERY",
      status: "RUNNING",
    },
  });

  try {
    const { currencyCode } = await syncStoreHealthSnapshot(shopId, admin);

    const batchSize = Math.min(Math.max(options.batchSize ?? 50, 10), 100);
    const maxProducts = options.maxProducts ?? 25000;
    const seenShopifyIds: string[] = [];
    let after: string | null = null;
    let hasNextPage = true;
    let completedFullScan = true;

    while (hasNextPage) {
      const response: { data: ProductsSyncQueryResult } =
        await executeShopifyGraphql<ProductsSyncQueryResult>(admin, PRODUCTS_SYNC_QUERY, {
          first: batchSize,
          after,
        });
      const data = response.data;

      const edges = data.products.edges;
      if (edges.length > 0) {
        await prisma.$transaction(async (tx) => {
          for (const edge of edges) {
            if (seenShopifyIds.length >= maxProducts) {
              completedFullScan = false;
              break;
            }
            await upsertNormalizedProduct(tx, shopId, currencyCode, edge.node);
            seenShopifyIds.push(edge.node.id);
          }
        });
      }

      if (seenShopifyIds.length >= maxProducts) {
        completedFullScan = !data.products.pageInfo.hasNextPage;
        break;
      }

      hasNextPage = data.products.pageInfo.hasNextPage;
      after = data.products.pageInfo.endCursor;
    }

    let softDeletedCount = 0;
    if (completedFullScan && seenShopifyIds.length > 0) {
      const deleted = await prisma.product.updateMany({
        where: {
          shopId,
          deletedAt: null,
          shopifyProductId: { notIn: seenShopifyIds },
        },
        data: { deletedAt: new Date() },
      });
      softDeletedCount = deleted.count;
    }

    await prisma.$transaction([
      prisma.shop.update({
        where: { id: shopId },
        data: { lastSyncedAt: new Date() },
      }),
      prisma.bulkOperation.update({
        where: { id: bulkJob.id },
        data: {
          status: "COMPLETED",
          totalItems: seenShopifyIds.length,
          successCount: seenShopifyIds.length,
          completedAt: new Date(),
        },
      }),
    ]);

    return {
      syncedCount: seenShopifyIds.length,
      softDeletedCount,
      currencyCode,
    };
  } catch (error) {
    await prisma.bulkOperation.update({
      where: { id: bulkJob.id },
      data: {
        status: "FAILED",
        errorMessage: error instanceof Error ? error.message : "Catalog sync failed",
        completedAt: new Date(),
      },
    });
    throw error;
  }
}

export async function syncSingleProductFromShopify(
  shopId: string,
  shopifyProductId: string,
  admin: AdminGraphqlClient,
) {
  const shop = await prisma.shop.findUnique({ where: { id: shopId } });
  const currencyCode = shop?.currencyCode ?? "USD";

  const { data } = await executeShopifyGraphql<SingleProductQueryResult>(
    admin,
    SINGLE_PRODUCT_QUERY,
    { id: shopifyProductId },
  );

  if (!data.product) {
    await prisma.product.updateMany({
      where: { shopId, shopifyProductId },
      data: { deletedAt: new Date() },
    });
    return null;
  }

  return prisma.$transaction((tx) =>
    upsertNormalizedProduct(tx, shopId, currencyCode, data.product!),
  );
}

const BULK_PRODUCTS_GRAPHQL = `{
  products {
    edges {
      node {
        id
        title
        handle
        descriptionHtml
        productType
        vendor
        status
        seo {
          title
          description
        }
        category {
          id
          name
          fullName
        }
        onlineStoreUrl
        hasOnlyDefaultVariant
        totalInventory
        updatedAt
        images {
          edges {
            node {
              id
              url
              altText
              width
              height
            }
          }
        }
        variants {
          edges {
            node {
              id
              title
              sku
              barcode
              price
              compareAtPrice
              inventoryQuantity
              availableForSale
              position
              inventoryItem {
                id
                sku
              }
            }
          }
        }
      }
    }
  }
}`;

export async function startBulkCatalogSync(shopId: string, admin: AdminGraphqlClient) {
  const { data } = await executeShopifyGraphql<{
    bulkOperationRunQuery: {
      bulkOperation: { id: string; status: string } | null;
      userErrors: Array<{ field?: string[]; message: string }>;
    };
  }>(admin, BULK_OPERATION_RUN_QUERY_MUTATION, { query: BULK_PRODUCTS_GRAPHQL });

  if (
    data.bulkOperationRunQuery.userErrors.length > 0 ||
    !data.bulkOperationRunQuery.bulkOperation
  ) {
    throw new Error(
      data.bulkOperationRunQuery.userErrors[0]?.message || "Unable to start Shopify Bulk Query.",
    );
  }

  return prisma.bulkOperation.create({
    data: {
      shopId,
      operationType: "SYNC_QUERY",
      status: "RUNNING",
      shopifyBulkOpId: data.bulkOperationRunQuery.bulkOperation.id,
    },
  });
}

export async function pollAndCompleteBulkSync(
  shopId: string,
  bulkOperationId: string,
  admin: AdminGraphqlClient,
) {
  const { data } = await executeShopifyGraphql<{
    currentBulkOperation: {
      id: string;
      status: string;
      errorCode: string | null;
      url: string | null;
    } | null;
  }>(admin, CURRENT_BULK_OPERATION_QUERY, { type: "QUERY" });

  const current = data.currentBulkOperation;
  if (!current || current.status === "RUNNING" || current.status === "CREATED") {
    return { status: current?.status ?? "RUNNING", syncedCount: 0 };
  }

  if (current.status !== "COMPLETED" || !current.url) {
    await prisma.bulkOperation.update({
      where: { id: bulkOperationId },
      data: {
        status: "FAILED",
        errorMessage: current.errorCode || `Bulk operation ended with status ${current.status}`,
        completedAt: new Date(),
      },
    });
    return { status: "FAILED", syncedCount: 0 };
  }

  const response = await fetch(current.url);
  if (!response.ok) {
    throw new Error(`Failed to download Shopify bulk result (${response.status})`);
  }

  const jsonl = await response.text();
  const nodes = parseShopifyBulkProductsJsonl(jsonl);
  const shop = await prisma.shop.findUnique({ where: { id: shopId } });
  const currencyCode = shop?.currencyCode ?? "USD";

  await prisma.$transaction(async (tx) => {
    for (const node of nodes) {
      await upsertNormalizedProduct(tx, shopId, currencyCode, node);
    }
  });

  await prisma.bulkOperation.update({
    where: { id: bulkOperationId },
    data: {
      status: "COMPLETED",
      totalItems: nodes.length,
      successCount: nodes.length,
      completedAt: new Date(),
    },
  });

  return { status: "COMPLETED", syncedCount: nodes.length };
}
