import { describe, expect, it } from "vitest";
import { evaluateProductShoppingFeed } from "../../app/services/audit/feed-engine";
import type { AuditInputProduct } from "../../app/services/audit/types";

function makeFeedProduct(overrides: Partial<AuditInputProduct> = {}): AuditInputProduct {
  return {
    id: "prod_1",
    shopifyProductId: "gid://shopify/Product/1",
    title: "TrailCraft Merino Wool Running Socks - Navy",
    handle: "merino-wool-socks",
    descriptionText: "Durable merino wool running socks with reinforced heel and toe.",
    productType: "Socks",
    vendor: "TrailCraft",
    status: "ACTIVE",
    seoTitle: "Merino Wool Socks",
    seoDescription: "Durable merino wool socks.",
    categoryGid: "gid://shopify/TaxonomyCategory/aa-1",
    categoryName: "Apparel > Socks",
    onlineStoreUrl: "https://store.example.com/products/merino-wool-socks",
    totalInventory: 10,
    images: [
      {
        id: "img_1",
        url: "https://cdn.shopify.com/socks.jpg",
        altText: "Socks",
        width: 800,
        height: 800,
      },
    ],
    variants: [
      {
        id: "var_1",
        shopifyVariantId: "gid://shopify/ProductVariant/1",
        title: "Medium",
        sku: "TC-SOCK-M",
        barcode: "012345678905",
        price: 24.99,
        compareAtPrice: null,
        currencyCode: "USD",
        inventoryQuantity: 10,
        availableForSale: true,
      },
    ],
    ...overrides,
  };
}

describe("Google Shopping Feed Audit Engine", () => {
  it("passes compliant product with valid GS1 GTIN, HTTPS link, image, price, and category", () => {
    const result = evaluateProductShoppingFeed(
      makeFeedProduct(),
      "USD",
      "https://store.example.com",
    );
    expect(result.findings).toHaveLength(0);
  });

  it("flags invalid GTIN check digit as CRITICAL while allowing valid MPN-only products without marking GTIN universally mandatory", () => {
    const badGtinProduct = makeFeedProduct({
      variants: [
        {
          id: "var_1",
          shopifyVariantId: "gid://shopify/ProductVariant/1",
          title: "Medium",
          sku: "MPN-123",
          barcode: "012345678900", // invalid check digit
          price: 24.99,
          compareAtPrice: null,
          currencyCode: "USD",
          inventoryQuantity: 10,
          availableForSale: true,
        },
      ],
    });
    const badResult = evaluateProductShoppingFeed(badGtinProduct, "USD");
    expect(
      badResult.findings.some(
        (f) => f.ruleCode === "FEED_INVALID_GTIN" && f.severity === "CRITICAL",
      ),
    ).toBe(true);

    const mpnOnlyProduct = makeFeedProduct({
      variants: [
        {
          id: "var_1",
          shopifyVariantId: "gid://shopify/ProductVariant/1",
          title: "Medium",
          sku: "CUSTOM-MPN-01",
          barcode: "",
          price: 24.99,
          compareAtPrice: null,
          currencyCode: "USD",
          inventoryQuantity: 10,
          availableForSale: true,
        },
      ],
    });
    const mpnResult = evaluateProductShoppingFeed(mpnOnlyProduct, "USD");
    expect(mpnResult.findings.some((f) => f.ruleCode === "FEED_INVALID_GTIN")).toBe(false);
    expect(mpnResult.findings.some((f) => f.ruleCode === "FEED_MISSING_IDENTIFIER_PAIR")).toBe(
      false,
    );
  });

  it("detects promotional title text, low-res images, missing brand, and currency mismatch", () => {
    const problemProduct = makeFeedProduct({
      title: "BEST PRICE RUNNING SOCKS FREE SHIPPING!!!",
      vendor: "",
      categoryGid: null,
      images: [
        {
          id: "img_1",
          url: "https://cdn.shopify.com/small.jpg",
          altText: "",
          width: 300,
          height: 300,
        },
      ],
      variants: [
        {
          id: "var_1",
          shopifyVariantId: "gid://shopify/ProductVariant/1",
          title: "Medium",
          sku: "",
          barcode: "",
          price: 19.99,
          compareAtPrice: null,
          currencyCode: "EUR",
          inventoryQuantity: 0,
          availableForSale: false,
        },
      ],
    });

    const result = evaluateProductShoppingFeed(problemProduct, "USD");
    const codes = result.findings.map((f) => f.ruleCode);

    expect(codes).toContain("FEED_PROMOTIONAL_TEXT_TITLE");
    expect(codes).toContain("FEED_LOW_RES_IMAGE");
    expect(codes).toContain("FEED_MISSING_BRAND");
    expect(codes).toContain("FEED_INVALID_PRICE");
    expect(codes).toContain("FEED_MISSING_IDENTIFIER_PAIR");
    expect(codes).toContain("FEED_MISSING_CATEGORY");
    expect(codes).toContain("FEED_OUT_OF_STOCK_ONLY");
  });
});
