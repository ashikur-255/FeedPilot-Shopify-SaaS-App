import { describe, expect, it } from "vitest";
import { parseShopifyBulkProductsJsonl } from "../../app/services/sync/bulk-jsonl.server";

describe("parseShopifyBulkProductsJsonl", () => {
  it("reconstructs parent products with child variants and images using __parentId", () => {
    const jsonl = [
      JSON.stringify({
        id: "gid://shopify/Product/100",
        title: "Canvas Backpack",
        handle: "canvas-backpack",
        descriptionHtml: "<p>Heavy-duty backpack</p>",
        productType: "Bags",
        vendor: "Northline",
        status: "ACTIVE",
      }),
      JSON.stringify({
        id: "gid://shopify/ProductVariant/200",
        __parentId: "gid://shopify/Product/100",
        title: "Olive",
        sku: "NL-BP-OLV",
        barcode: "012345678905",
        price: "79.00",
        availableForSale: true,
      }),
      JSON.stringify({
        id: "gid://shopify/ProductImage/300",
        __parentId: "gid://shopify/Product/100",
        url: "https://cdn.shopify.com/backpack.jpg",
        altText: "Olive canvas backpack",
        width: 1200,
        height: 1200,
      }),
    ].join("\n");

    const products = parseShopifyBulkProductsJsonl(jsonl);

    expect(products).toHaveLength(1);
    expect(products[0]?.title).toBe("Canvas Backpack");
    expect(products[0]?.variants.edges).toHaveLength(1);
    expect(products[0]?.variants.edges[0]?.node.sku).toBe("NL-BP-OLV");
    expect(products[0]?.images.edges).toHaveLength(1);
    expect(products[0]?.images.edges[0]?.node.altText).toBe("Olive canvas backpack");
  });
});
