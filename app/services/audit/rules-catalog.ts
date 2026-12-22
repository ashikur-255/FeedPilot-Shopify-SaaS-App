import type { AuditRuleDefinition } from "./types";

const GMC_SPEC_URL = "https://support.google.com/merchants/answer/7052112";
const GOOGLE_SEO_URL = "https://developers.google.com/search/docs/appearance/title-link";

export const AUDIT_RULES_CATALOG: AuditRuleDefinition[] = [
  // SEO Rules
  {
    code: "SEO_MISSING_TITLE",
    domain: "SEO",
    severity: "CRITICAL",
    requirementType: "BEST_PRACTICE",
    title: "Missing SEO meta title",
    description:
      "Product does not define a custom SEO title; search engines fall back to the raw product title.",
    sourceUrl: GOOGLE_SEO_URL,
    autoFixable: true,
  },
  {
    code: "SEO_MISSING_DESCRIPTION",
    domain: "SEO",
    severity: "CRITICAL",
    requirementType: "BEST_PRACTICE",
    title: "Missing SEO meta description",
    description:
      "Product lacks a custom meta description to summarize key value in search snippets.",
    sourceUrl: GOOGLE_SEO_URL,
    autoFixable: true,
  },
  {
    code: "SEO_EMPTY_PRODUCT_DESCRIPTION",
    domain: "SEO",
    severity: "CRITICAL",
    requirementType: "BEST_PRACTICE",
    title: "Empty product description",
    description:
      "Product body description is empty, providing no context for shoppers or crawlers.",
    autoFixable: false,
  },
  {
    code: "SEO_WEAK_DESCRIPTION",
    domain: "SEO",
    severity: "WARNING",
    requirementType: "BEST_PRACTICE",
    title: "Thin product description",
    description:
      "Product description is brief (under 80 characters) and may lack helpful specifications or differentiators.",
    autoFixable: false,
  },
  {
    code: "SEO_MISSING_IMAGES",
    domain: "SEO",
    severity: "CRITICAL",
    requirementType: "BEST_PRACTICE",
    title: "Missing product images",
    description: "Product has no images attached.",
    autoFixable: false,
  },
  {
    code: "SEO_MISSING_IMAGE_ALT",
    domain: "SEO",
    severity: "WARNING",
    requirementType: "BEST_PRACTICE",
    title: "Missing image alt text",
    description:
      "One or more product images are missing descriptive alt text for accessibility and image SEO.",
    autoFixable: false,
  },
  {
    code: "SEO_DUPLICATE_TITLE",
    domain: "SEO",
    severity: "WARNING",
    requirementType: "BEST_PRACTICE",
    title: "Duplicate SEO title in catalog",
    description: "Another product in the store shares the exact same SEO title.",
    sourceUrl: GOOGLE_SEO_URL,
    autoFixable: true,
  },
  {
    code: "SEO_DUPLICATE_DESCRIPTION",
    domain: "SEO",
    severity: "WARNING",
    requirementType: "BEST_PRACTICE",
    title: "Duplicate SEO description in catalog",
    description: "Another product in the store shares the exact same SEO meta description.",
    autoFixable: true,
  },
  {
    code: "SEO_EMPTY_HANDLE",
    domain: "SEO",
    severity: "CRITICAL",
    requirementType: "MANDATORY",
    title: "Empty product URL handle",
    description: "Product is missing a clean URL handle.",
    autoFixable: true,
  },
  {
    code: "SEO_MISSING_PRODUCT_TYPE",
    domain: "SEO",
    severity: "RECOMMENDATION",
    requirementType: "BEST_PRACTICE",
    title: "Missing product type",
    description:
      "Product type is blank, limiting storefront organization and feed rule segmentation.",
    autoFixable: true,
  },

  // Google Shopping Feed Rules
  {
    code: "FEED_INVALID_TITLE",
    domain: "SHOPPING_FEED",
    severity: "CRITICAL",
    requirementType: "MANDATORY",
    title: "Missing or over-length feed title",
    description:
      "Google Merchant Center requires a non-empty product title (maximum 150 characters).",
    sourceUrl: GMC_SPEC_URL,
    autoFixable: false,
  },
  {
    code: "FEED_PROMOTIONAL_TEXT_TITLE",
    domain: "SHOPPING_FEED",
    severity: "WARNING",
    requirementType: "MANDATORY",
    title: "Potential promotional text or all-caps in title",
    description:
      "Google Merchant Center disallows promotional copy (e.g. 'free shipping', 'best price') or excessive uppercase in titles.",
    sourceUrl: GMC_SPEC_URL,
    autoFixable: false,
  },
  {
    code: "FEED_MISSING_DESCRIPTION",
    domain: "SHOPPING_FEED",
    severity: "CRITICAL",
    requirementType: "MANDATORY",
    title: "Missing or over-length feed description",
    description:
      "Google Merchant Center requires an accurate product description (maximum 5,000 characters).",
    sourceUrl: GMC_SPEC_URL,
    autoFixable: false,
  },
  {
    code: "FEED_MISSING_IMAGE_LINK",
    domain: "SHOPPING_FEED",
    severity: "CRITICAL",
    requirementType: "MANDATORY",
    title: "Missing primary image link",
    description: "Google Merchant Center requires a valid image_link URL for every product.",
    sourceUrl: GMC_SPEC_URL,
    autoFixable: false,
  },
  {
    code: "FEED_LOW_RES_IMAGE",
    domain: "SHOPPING_FEED",
    severity: "WARNING",
    requirementType: "BEST_PRACTICE",
    title: "Low-resolution primary product image",
    description:
      "Primary image is below 500x500px; Google recommends at least 500x500px for non-apparel (higher for apparel).",
    sourceUrl: GMC_SPEC_URL,
    autoFixable: false,
  },
  {
    code: "FEED_INVALID_LINK",
    domain: "SHOPPING_FEED",
    severity: "CRITICAL",
    requirementType: "MANDATORY",
    title: "Missing or non-HTTPS product landing link",
    description:
      "Google Merchant Center requires a valid HTTP/HTTPS landing page URL matching your verified store domain.",
    sourceUrl: GMC_SPEC_URL,
    autoFixable: false,
  },
  {
    code: "FEED_INVALID_PRICE",
    domain: "SHOPPING_FEED",
    severity: "CRITICAL",
    requirementType: "MANDATORY",
    title: "Missing or invalid variant price",
    description:
      "Every submitted variant requires a positive numeric price and valid ISO 4217 currency code.",
    sourceUrl: GMC_SPEC_URL,
    autoFixable: false,
  },
  {
    code: "FEED_MISSING_BRAND",
    domain: "SHOPPING_FEED",
    severity: "WARNING",
    requirementType: "CONDITIONAL",
    title: "Missing product brand (vendor)",
    description:
      "Brand is required for new non-media products and whenever a manufacturer-assigned GTIN is supplied.",
    sourceUrl: GMC_SPEC_URL,
    autoFixable: true,
  },
  {
    code: "FEED_INVALID_GTIN",
    domain: "SHOPPING_FEED",
    severity: "CRITICAL",
    requirementType: "CONDITIONAL",
    title: "Invalid GTIN barcode format or check digit",
    description:
      "Submitted barcode fails GS1 Modulo-10 check-digit or length validation (8, 12, 13, or 14 digits). Never fabricate GTINs.",
    sourceUrl: GMC_SPEC_URL,
    autoFixable: true,
  },
  {
    code: "FEED_MISSING_IDENTIFIER_PAIR",
    domain: "SHOPPING_FEED",
    severity: "WARNING",
    requirementType: "CONDITIONAL",
    title: "Missing both GTIN and MPN/SKU identifier",
    description:
      "GTIN is only required when assigned by the manufacturer; if a product has no GTIN, Google expects MPN and brand (unless custom-made).",
    sourceUrl: GMC_SPEC_URL,
    autoFixable: true,
  },
  {
    code: "FEED_MISSING_CATEGORY",
    domain: "SHOPPING_FEED",
    severity: "RECOMMENDATION",
    requirementType: "BEST_PRACTICE",
    title: "Missing Shopify/Google product category",
    description:
      "Assigning a standardized product taxonomy category improves Google Shopping classification accuracy.",
    sourceUrl: GMC_SPEC_URL,
    autoFixable: false,
  },
  {
    code: "FEED_OUT_OF_STOCK_ONLY",
    domain: "SHOPPING_FEED",
    severity: "RECOMMENDATION",
    requirementType: "BEST_PRACTICE",
    title: "All variants currently out of stock",
    description:
      "Product variants are marked unavailable/out of stock, which maps to out_of_stock in Shopping feeds.",
    sourceUrl: GMC_SPEC_URL,
    autoFixable: false,
  },
  {
    code: "FEED_CONDITION_UNSET",
    domain: "SHOPPING_FEED",
    severity: "RECOMMENDATION",
    requirementType: "CONDITIONAL",
    title: "Verify product condition if used or refurbished",
    description:
      "Google defaults condition to 'new', but 'condition' is mandatory if any item is used or refurbished.",
    sourceUrl: GMC_SPEC_URL,
    autoFixable: false,
  },
];
