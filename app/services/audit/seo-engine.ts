import type { AuditFinding, AuditInputProduct } from "./types";

export interface CatalogDuplicateSets {
  duplicateSeoTitles: Set<string>;
  duplicateSeoDescriptions: Set<string>;
}

export function findCatalogDuplicates(products: AuditInputProduct[]): CatalogDuplicateSets {
  const titleCounts = new Map<string, number>();
  const descCounts = new Map<string, number>();

  for (const product of products) {
    const t = product.seoTitle.trim().toLowerCase();
    if (t) titleCounts.set(t, (titleCounts.get(t) ?? 0) + 1);

    const d = product.seoDescription.trim().toLowerCase();
    if (d) descCounts.set(d, (descCounts.get(d) ?? 0) + 1);
  }

  const duplicateSeoTitles = new Set<string>();
  for (const [value, count] of titleCounts.entries()) {
    if (count > 1) duplicateSeoTitles.add(value);
  }

  const duplicateSeoDescriptions = new Set<string>();
  for (const [value, count] of descCounts.entries()) {
    if (count > 1) duplicateSeoDescriptions.add(value);
  }

  return { duplicateSeoTitles, duplicateSeoDescriptions };
}

export interface SeoEvaluationResult {
  findings: AuditFinding[];
  passedRuleCodes: string[];
}

/**
 * Evaluates all 10 FeedPilot SEO rules for a single product.
 * Clearly separates best-practice guidance from mandatory requirements.
 */
export function evaluateProductSeo(
  product: AuditInputProduct,
  duplicates: CatalogDuplicateSets,
): SeoEvaluationResult {
  const findings: AuditFinding[] = [];
  const passedRuleCodes: string[] = [];

  const seoTitle = product.seoTitle.trim();
  const seoDesc = product.seoDescription.trim();
  const bodyText = product.descriptionText.trim();
  const handle = product.handle.trim();
  const productType = product.productType.trim();

  // 1. Missing SEO title
  if (!seoTitle) {
    findings.push({
      ruleCode: "SEO_MISSING_TITLE",
      domain: "SEO",
      severity: "CRITICAL",
      requirementType: "BEST_PRACTICE",
      field: "seoTitle",
      currentValue: "",
      message: "Custom SEO title is missing.",
      recommendation:
        "Add a clear, descriptive SEO title (best practice: ~50-60 characters to avoid search snippet truncation; not a hard Google ranking rule).",
    });
  } else {
    passedRuleCodes.push("SEO_MISSING_TITLE");

    // 6. Duplicate SEO title
    if (duplicates.duplicateSeoTitles.has(seoTitle.toLowerCase())) {
      findings.push({
        ruleCode: "SEO_DUPLICATE_TITLE",
        domain: "SEO",
        severity: "WARNING",
        requirementType: "BEST_PRACTICE",
        field: "seoTitle",
        currentValue: seoTitle,
        message: "This SEO title is shared with at least one other product in your catalog.",
        recommendation:
          "Differentiate SEO titles using unique attributes such as model, material, or pack size.",
      });
    } else {
      passedRuleCodes.push("SEO_DUPLICATE_TITLE");
    }
  }

  // 2. Missing SEO description
  if (!seoDesc) {
    findings.push({
      ruleCode: "SEO_MISSING_DESCRIPTION",
      domain: "SEO",
      severity: "CRITICAL",
      requirementType: "BEST_PRACTICE",
      field: "seoDescription",
      currentValue: "",
      message: "Custom SEO meta description is missing.",
      recommendation:
        "Write a concise summary highlighting primary product benefits (best practice: ~120-155 characters for search snippet readability).",
    });
  } else {
    passedRuleCodes.push("SEO_MISSING_DESCRIPTION");

    // 7. Duplicate SEO description
    if (duplicates.duplicateSeoDescriptions.has(seoDesc.toLowerCase())) {
      findings.push({
        ruleCode: "SEO_DUPLICATE_DESCRIPTION",
        domain: "SEO",
        severity: "WARNING",
        requirementType: "BEST_PRACTICE",
        field: "seoDescription",
        currentValue: seoDesc,
        message: "This SEO description duplicates another product in your catalog.",
        recommendation:
          "Customize meta descriptions per product to avoid duplicate search snippets.",
      });
    } else {
      passedRuleCodes.push("SEO_DUPLICATE_DESCRIPTION");
    }
  }

  // 3 & 10. Empty or weak product description
  if (!bodyText) {
    findings.push({
      ruleCode: "SEO_EMPTY_PRODUCT_DESCRIPTION",
      domain: "SEO",
      severity: "CRITICAL",
      requirementType: "BEST_PRACTICE",
      field: "descriptionHtml",
      currentValue: "",
      message: "Product description is empty.",
      recommendation: "Add detailed product features, dimensions, materials, and usage guidance.",
    });
  } else {
    passedRuleCodes.push("SEO_EMPTY_PRODUCT_DESCRIPTION");

    if (bodyText.length < 80) {
      findings.push({
        ruleCode: "SEO_WEAK_DESCRIPTION",
        domain: "SEO",
        severity: "WARNING",
        requirementType: "BEST_PRACTICE",
        field: "descriptionHtml",
        currentValue: bodyText,
        message: `Product description is short (${bodyText.length} characters).`,
        recommendation:
          "Expand the description with verifiable specs and sizing details so shoppers and search engines have sufficient context.",
      });
    } else {
      passedRuleCodes.push("SEO_WEAK_DESCRIPTION");
    }
  }

  // 4 & 5. Missing images and missing alt text
  if (product.images.length === 0) {
    findings.push({
      ruleCode: "SEO_MISSING_IMAGES",
      domain: "SEO",
      severity: "CRITICAL",
      requirementType: "BEST_PRACTICE",
      field: "images",
      currentValue: "0 images",
      message: "No product images found.",
      recommendation: "Upload at least one clear product image in Shopify Admin.",
    });
  } else {
    passedRuleCodes.push("SEO_MISSING_IMAGES");

    const missingAltCount = product.images.filter((img) => !img.altText.trim()).length;
    if (missingAltCount > 0) {
      findings.push({
        ruleCode: "SEO_MISSING_IMAGE_ALT",
        domain: "SEO",
        severity: "WARNING",
        requirementType: "BEST_PRACTICE",
        field: "imageAltText",
        currentValue: `${missingAltCount} of ${product.images.length} images missing alt text`,
        message: `${missingAltCount} product image(s) are missing alt text.`,
        recommendation: "Add concise, descriptive alt text describing what the product looks like.",
      });
    } else {
      passedRuleCodes.push("SEO_MISSING_IMAGE_ALT");
    }
  }

  // 8. Empty URL handle
  if (!handle) {
    findings.push({
      ruleCode: "SEO_EMPTY_HANDLE",
      domain: "SEO",
      severity: "CRITICAL",
      requirementType: "MANDATORY",
      field: "handle",
      currentValue: "",
      message: "Product URL handle is empty.",
      recommendation: "Set a clean, lowercase, hyphen-separated URL handle.",
    });
  } else {
    passedRuleCodes.push("SEO_EMPTY_HANDLE");
  }

  // 9. Missing product type
  if (!productType) {
    findings.push({
      ruleCode: "SEO_MISSING_PRODUCT_TYPE",
      domain: "SEO",
      severity: "RECOMMENDATION",
      requirementType: "BEST_PRACTICE",
      field: "productType",
      currentValue: "",
      message: "Product type is not set.",
      recommendation:
        "Set a structured product type to improve collection filtering and feed mapping.",
    });
  } else {
    passedRuleCodes.push("SEO_MISSING_PRODUCT_TYPE");
  }

  return { findings, passedRuleCodes };
}
