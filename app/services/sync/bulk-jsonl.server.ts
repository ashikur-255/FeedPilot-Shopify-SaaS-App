import type {
  ShopifyProductImageNode,
  ShopifyProductNode,
  ShopifyProductVariantNode,
} from "../shopify/queries.server";

interface BulkJsonlRecord {
  id?: string;
  __parentId?: string;
  [key: string]: unknown;
}

/**
 * Reconstructs Shopify bulkOperationRunQuery flat JSONL lines (products + child variants/images via __parentId)
 * into normalized ShopifyProductNode objects.
 */
export function parseShopifyBulkProductsJsonl(jsonlText: string): ShopifyProductNode[] {
  const products = new Map<string, ShopifyProductNode>();
  const variantsByParent = new Map<string, ShopifyProductVariantNode[]>();
  const imagesByParent = new Map<string, ShopifyProductImageNode[]>();

  const lines = jsonlText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    const record = JSON.parse(line) as BulkJsonlRecord;
    const id = typeof record.id === "string" ? record.id : "";
    const parentId = typeof record.__parentId === "string" ? record.__parentId : undefined;

    if (id.startsWith("gid://shopify/Product/")) {
      products.set(id, {
        id,
        title: String(record.title ?? ""),
        handle: String(record.handle ?? ""),
        descriptionHtml: String(record.descriptionHtml ?? ""),
        productType: String(record.productType ?? ""),
        vendor: String(record.vendor ?? ""),
        status: String(record.status ?? "ACTIVE"),
        seo: (record.seo as ShopifyProductNode["seo"]) ?? { title: null, description: null },
        category: (record.category as ShopifyProductNode["category"]) ?? null,
        onlineStoreUrl: typeof record.onlineStoreUrl === "string" ? record.onlineStoreUrl : null,
        hasOnlyDefaultVariant: Boolean(record.hasOnlyDefaultVariant),
        totalInventory: typeof record.totalInventory === "number" ? record.totalInventory : 0,
        updatedAt:
          typeof record.updatedAt === "string" ? record.updatedAt : new Date().toISOString(),
        images: { edges: [] },
        variants: { edges: [] },
      });
    } else if (id.startsWith("gid://shopify/ProductVariant/") && parentId) {
      const list = variantsByParent.get(parentId) ?? [];
      list.push({
        id,
        title: String(record.title ?? "Default Title"),
        sku: typeof record.sku === "string" ? record.sku : null,
        barcode: typeof record.barcode === "string" ? record.barcode : null,
        price: String(record.price ?? "0.00"),
        compareAtPrice: typeof record.compareAtPrice === "string" ? record.compareAtPrice : null,
        inventoryQuantity:
          typeof record.inventoryQuantity === "number" ? record.inventoryQuantity : 0,
        availableForSale: record.availableForSale !== false,
        position: typeof record.position === "number" ? record.position : list.length + 1,
        inventoryItem: (record.inventoryItem as ShopifyProductVariantNode["inventoryItem"]) ?? null,
      });
      variantsByParent.set(parentId, list);
    } else if (
      (id.startsWith("gid://shopify/ProductImage/") ||
        id.startsWith("gid://shopify/MediaImage/")) &&
      parentId
    ) {
      const list = imagesByParent.get(parentId) ?? [];
      list.push({
        id,
        url: String(record.url ?? ""),
        altText: typeof record.altText === "string" ? record.altText : null,
        width: typeof record.width === "number" ? record.width : null,
        height: typeof record.height === "number" ? record.height : null,
      });
      imagesByParent.set(parentId, list);
    }
  }

  for (const [productId, product] of products.entries()) {
    product.variants = {
      edges: (variantsByParent.get(productId) ?? []).map((node) => ({ node })),
    };
    product.images = {
      edges: (imagesByParent.get(productId) ?? []).map((node) => ({ node })),
    };
  }

  return Array.from(products.values());
}
