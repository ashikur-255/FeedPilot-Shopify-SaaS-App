import { describe, expect, it } from "vitest";
import { evaluateProductSeo, findCatalogDuplicates } from "../../app/services/audit/seo-engine";
import type { AuditInputProduct } from "../../app/services/audit/types";

function makeProduct(overrides: Partial<AuditInputProduct> = {}): AuditInputProduct {
  return {
    id: "prod_1",
    shopifyProductId: "gid://shopify/Product/1",
    title: "Merino Wool Running Socks",
    handle: "merino-wool-running-socks",
    descriptionText:
      "Breathable merino wool running socks designed with arch support, moisture-wicking fibers, and reinforced heel cushioning for long-distance runners.",
    productType: "Running Socks",
    vendor: "TrailCraft",
    status: "ACTIVE",
    seoTitle: "Merino Wool Running Socks | TrailCraft",
    seoDescription:
      "Shop breathable merino wool running socks with reinforced cushioning and moisture-wicking comfort for trail and road runs.",
    categoryGid: "gid://shopify/TaxonomyCategory/aa-1",
    categoryName: "Apparel",
    onlineStoreUrl: "https://example.myshopify.com/products/merino-wool-running-socks",
    totalInventory: 25,
    variants: [],
    images: [
      {
        id: "img_1",
        url: "https://cdn.shopify.com/socks.jpg",
        altText: "Merino wool socks",
        width: 1000,
        height: 1000,
      },
    ],
    ...overrides,
  };
}

describe("SEO Audit Engine", () => {
  it("passes all 10 rules for a well-optimized unique product", () => {
    const product = makeProduct();
    const dupes = findCatalogDuplicates([product]);
    const result = evaluateProductSeo(product, dupes);

    expect(result.findings).toHaveLength(0);
    expect(result.passedRuleCodes).toContain("SEO_MISSING_TITLE");
    expect(result.passedRuleCodes).toContain("SEO_EMPTY_HANDLE");
  });

  it("detects missing SEO metadata, empty handle, missing images/alt, weak copy, and missing productType", () => {
    const broken = makeProduct({
      seoTitle: "",
      seoDescription: "",
      descriptionText: "Short text",
      handle: "",
      productType: "",
      images: [],
    });
    const dupes = findCatalogDuplicates([broken]);
    const result = evaluateProductSeo(broken, dupes);
    const codes = result.findings.map((f) => f.ruleCode);

    expect(codes).toContain("SEO_MISSING_TITLE");
    expect(codes).toContain("SEO_MISSING_DESCRIPTION");
    expect(codes).toContain("SEO_WEAK_DESCRIPTION");
    expect(codes).toContain("SEO_MISSING_IMAGES");
    expect(codes).toContain("SEO_EMPTY_HANDLE");
    expect(codes).toContain("SEO_MISSING_PRODUCT_TYPE");
  });

  it("detects duplicate SEO titles and descriptions across catalog and missing image alt text", () => {
    const p1 = makeProduct({
      id: "prod_1",
      images: [
        { id: "img_1", url: "https://cdn.shopify.com/1.jpg", altText: "", width: 800, height: 800 },
      ],
    });
    const p2 = makeProduct({ id: "prod_2" });
    const dupes = findCatalogDuplicates([p1, p2]);
    const result = evaluateProductSeo(p1, dupes);
    const codes = result.findings.map((f) => f.ruleCode);

    expect(codes).toContain("SEO_DUPLICATE_TITLE");
    expect(codes).toContain("SEO_DUPLICATE_DESCRIPTION");
    expect(codes).toContain("SEO_MISSING_IMAGE_ALT");
  });
});
