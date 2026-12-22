import { classifyGtinFormat, isValidGtin, normalizeGtin } from "./gs1";
import type { AuditFinding, AuditInputProduct } from "./types";

const PROMOTIONAL_PATTERNS = [
  /\bfree\s+shipping\b/i,
  /\bbest\s+price\b/i,
  /\b\d+%\s*off\b/i,
  /\bbuy\s+now\b/i,
  /\bsale\b/i,
  /\bcheap(est)?\b/i,
  /!{2,}/,
];

const USED_OR_REFURBISHED_HINT = /\b(used|refurbished|reconditioned|pre-owned|open box)\b/i;

function isMostlyUppercase(text: string): boolean {
  const letters = text.replace(/[^a-zA-Z]/g, "");
  if (letters.length < 6) return false;
  const upperCount = letters.replace(/[^A-Z]/g, "").length;
  return upperCount / letters.length > 0.75;
}

function isValidHttpUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export interface FeedEvaluationResult {
  findings: AuditFinding[];
  passedRuleCodes: string[];
}

/**
 * Evaluates a product and its variants against documented Google Merchant Center specifications.
 * Never treats GTIN as universally mandatory; distinguishes missing vs invalid data.
 */
export function evaluateProductShoppingFeed(
  product: AuditInputProduct,
  shopCurrencyCode: string,
  primaryDomainUrl?: string | null,
): FeedEvaluationResult {
  const findings: AuditFinding[] = [];
  const passedRuleCodes: string[] = [];

  const title = product.title.trim();
  const desc = product.descriptionText.trim();
  const vendor = product.vendor.trim();
  const primaryImage = product.images[0];

  // 1. Title validation (required, max 150 chars)
  if (!title || title.length > 150) {
    findings.push({
      ruleCode: "FEED_INVALID_TITLE",
      domain: "SHOPPING_FEED",
      severity: "CRITICAL",
      requirementType: "MANDATORY",
      field: "title",
      currentValue: title ? `${title.length} chars` : "",
      message: !title
        ? "Product title is empty."
        : `Product title exceeds Google Merchant Center's 150-character limit (${title.length} chars).`,
      recommendation:
        "Provide an accurate title between 1 and 150 characters matching the landing page.",
      sourceReference: "Google Merchant Center: title",
    });
  } else {
    passedRuleCodes.push("FEED_INVALID_TITLE");

    if (PROMOTIONAL_PATTERNS.some((rx) => rx.test(title)) || isMostlyUppercase(title)) {
      findings.push({
        ruleCode: "FEED_PROMOTIONAL_TEXT_TITLE",
        domain: "SHOPPING_FEED",
        severity: "WARNING",
        requirementType: "MANDATORY",
        field: "title",
        currentValue: title,
        message: "Title contains promotional phrasing or excessive uppercase characters.",
        recommendation:
          "Remove promotional claims (e.g., 'Free Shipping', '% Off') and all-caps formatting from product titles.",
        sourceReference: "Google Merchant Center: title editorial guidelines",
      });
    } else {
      passedRuleCodes.push("FEED_PROMOTIONAL_TEXT_TITLE");
    }
  }

  // 2. Description validation (required, max 5,000 chars)
  if (!desc || desc.length > 5000) {
    findings.push({
      ruleCode: "FEED_MISSING_DESCRIPTION",
      domain: "SHOPPING_FEED",
      severity: "CRITICAL",
      requirementType: "MANDATORY",
      field: "descriptionHtml",
      currentValue: desc ? `${desc.length} chars` : "",
      message: !desc
        ? "Product description is empty; required for Google Merchant Center."
        : `Description exceeds 5,000 characters (${desc.length} chars).`,
      recommendation:
        "Provide an accurate product description up to 5,000 characters without promotional spam.",
      sourceReference: "Google Merchant Center: description",
    });
  } else {
    passedRuleCodes.push("FEED_MISSING_DESCRIPTION");
  }

  // 3. Image link & resolution
  if (!primaryImage || !isValidHttpUrl(primaryImage.url)) {
    findings.push({
      ruleCode: "FEED_MISSING_IMAGE_LINK",
      domain: "SHOPPING_FEED",
      severity: "CRITICAL",
      requirementType: "MANDATORY",
      field: "image_link",
      currentValue: primaryImage?.url ?? "",
      message: "Missing valid primary product image URL.",
      recommendation: "Add a high-resolution product image over HTTPS.",
      sourceReference: "Google Merchant Center: image_link",
    });
  } else {
    passedRuleCodes.push("FEED_MISSING_IMAGE_LINK");

    if (
      primaryImage.width !== null &&
      primaryImage.height !== null &&
      (primaryImage.width < 500 || primaryImage.height < 500)
    ) {
      findings.push({
        ruleCode: "FEED_LOW_RES_IMAGE",
        domain: "SHOPPING_FEED",
        severity: "WARNING",
        requirementType: "BEST_PRACTICE",
        field: "image_link",
        currentValue: `${primaryImage.width}x${primaryImage.height}px`,
        message: `Primary image resolution (${primaryImage.width}x${primaryImage.height}px) is below 500x500px.`,
        recommendation:
          "Upload an image of at least 500x500px (higher for apparel) so Shopping feeds meet baseline clarity requirements.",
        sourceReference: "Google Merchant Center: image_link size requirements",
      });
    } else {
      passedRuleCodes.push("FEED_LOW_RES_IMAGE");
    }
  }

  // 4. Landing page URL link
  const fallbackStoreUrl =
    primaryDomainUrl && product.handle
      ? `${primaryDomainUrl.replace(/\/$/, "")}/products/${product.handle}`
      : null;
  const resolvedLink = product.onlineStoreUrl || fallbackStoreUrl;

  if (!isValidHttpUrl(resolvedLink)) {
    findings.push({
      ruleCode: "FEED_INVALID_LINK",
      domain: "SHOPPING_FEED",
      severity: "CRITICAL",
      requirementType: "MANDATORY",
      field: "onlineStoreUrl",
      currentValue: resolvedLink ?? "",
      message: "Valid product landing page URL could not be verified.",
      recommendation:
        "Ensure the product is published to the Online Store sales channel and has a valid URL handle.",
      sourceReference: "Google Merchant Center: link",
    });
  } else {
    passedRuleCodes.push("FEED_INVALID_LINK");
  }

  // 5. Brand (vendor)
  if (!vendor || vendor.length > 70) {
    findings.push({
      ruleCode: "FEED_MISSING_BRAND",
      domain: "SHOPPING_FEED",
      severity: "WARNING",
      requirementType: "CONDITIONAL",
      field: "vendor",
      currentValue: vendor,
      message: !vendor
        ? "Brand (Shopify vendor) is empty."
        : "Brand exceeds Google Merchant Center's 70-character limit.",
      recommendation:
        "Set the manufacturer brand in the Shopify Vendor field (required for most new branded products, except media/custom goods without a brand).",
      sourceReference: "Google Merchant Center: brand",
    });
  } else {
    passedRuleCodes.push("FEED_MISSING_BRAND");
  }

  // 6. Variant pricing, currency, availability, GTIN / MPN checks
  if (product.variants.length === 0) {
    findings.push({
      ruleCode: "FEED_INVALID_PRICE",
      domain: "SHOPPING_FEED",
      severity: "CRITICAL",
      requirementType: "MANDATORY",
      field: "price",
      currentValue: "No variants",
      message: "Product has no variants to supply price and availability.",
      recommendation: "Ensure the product has at least one variant with a valid price.",
      sourceReference: "Google Merchant Center: price",
    });
  } else {
    let allPricesValid = true;
    let hasInvalidGtin = false;
    let missingBothIdentifiers = false;
    let anyAvailable = false;

    for (const variant of product.variants) {
      if (
        !Number.isFinite(variant.price) ||
        variant.price <= 0 ||
        variant.currencyCode !== shopCurrencyCode
      ) {
        allPricesValid = false;
        findings.push({
          ruleCode: "FEED_INVALID_PRICE",
          domain: "SHOPPING_FEED",
          severity: "CRITICAL",
          requirementType: "MANDATORY",
          field: "price",
          variantId: variant.id,
          currentValue: `${variant.price} ${variant.currencyCode}`,
          message:
            variant.currencyCode !== shopCurrencyCode
              ? `Variant "${variant.title}" currency (${variant.currencyCode}) differs from store currency (${shopCurrencyCode}).`
              : `Variant "${variant.title}" has an invalid or non-positive price (${variant.price}).`,
          recommendation: "Set a positive numeric price matching the store's primary currency.",
          sourceReference: "Google Merchant Center: price",
        });
      }

      if (variant.availableForSale || variant.inventoryQuantity > 0) {
        anyAvailable = true;
      }

      const rawBarcode = variant.barcode.trim();
      const rawSku = variant.sku.trim();

      if (rawBarcode) {
        const format = classifyGtinFormat(rawBarcode);
        if (!format || !isValidGtin(rawBarcode)) {
          hasInvalidGtin = true;
          findings.push({
            ruleCode: "FEED_INVALID_GTIN",
            domain: "SHOPPING_FEED",
            severity: "CRITICAL",
            requirementType: "CONDITIONAL",
            field: "barcode",
            variantId: variant.id,
            currentValue: normalizeGtin(rawBarcode),
            message: `Variant "${variant.title}" barcode "${rawBarcode}" fails GS1 GTIN check-digit or format validation.`,
            recommendation:
              "Enter the exact manufacturer-assigned UPC/EAN/ISBN/ITF-14 barcode. If no manufacturer GTIN exists, clear the barcode instead of entering an internal or fabricated code.",
            sourceReference: "Google Merchant Center: gtin",
          });
        }
      } else if (!rawSku) {
        missingBothIdentifiers = true;
        findings.push({
          ruleCode: "FEED_MISSING_IDENTIFIER_PAIR",
          domain: "SHOPPING_FEED",
          severity: "WARNING",
          requirementType: "CONDITIONAL",
          field: "barcode",
          variantId: variant.id,
          currentValue: "No GTIN or MPN/SKU",
          message: `Variant "${variant.title}" has neither a barcode (GTIN) nor an MPN/SKU.`,
          recommendation:
            "GTIN is required only if assigned by the manufacturer. If this item has a manufacturer barcode, add it; if it does not, provide a valid MPN (or confirm custom/unbranded exemption).",
          sourceReference: "Google Merchant Center: unique product identifiers",
        });
      }
    }

    if (allPricesValid) passedRuleCodes.push("FEED_INVALID_PRICE");
    if (!hasInvalidGtin) passedRuleCodes.push("FEED_INVALID_GTIN");
    if (!missingBothIdentifiers) passedRuleCodes.push("FEED_MISSING_IDENTIFIER_PAIR");

    if (!anyAvailable) {
      findings.push({
        ruleCode: "FEED_OUT_OF_STOCK_ONLY",
        domain: "SHOPPING_FEED",
        severity: "RECOMMENDATION",
        requirementType: "BEST_PRACTICE",
        field: "availability",
        currentValue: "out_of_stock",
        message: "All variants are currently out of stock.",
        recommendation:
          "Ensure Shopify inventory reflects actual stock; Google Shopping maps unavailable variants to out_of_stock.",
        sourceReference: "Google Merchant Center: availability",
      });
    } else {
      passedRuleCodes.push("FEED_OUT_OF_STOCK_ONLY");
    }
  }

  // 7. Google / Shopify Taxonomy category
  if (!product.categoryGid) {
    findings.push({
      ruleCode: "FEED_MISSING_CATEGORY",
      domain: "SHOPPING_FEED",
      severity: "RECOMMENDATION",
      requirementType: "BEST_PRACTICE",
      field: "category",
      currentValue: "",
      message: "Shopify product taxonomy category is not assigned.",
      recommendation:
        "Assign a standardized product category in Shopify Admin to improve Google Shopping categorization.",
      sourceReference: "Google Merchant Center: google_product_category",
    });
  } else {
    passedRuleCodes.push("FEED_MISSING_CATEGORY");
  }

  // 8. Condition check when text hints at used/refurbished
  if (USED_OR_REFURBISHED_HINT.test(`${title} ${desc}`)) {
    findings.push({
      ruleCode: "FEED_CONDITION_UNSET",
      domain: "SHOPPING_FEED",
      severity: "WARNING",
      requirementType: "CONDITIONAL",
      field: "condition",
      currentValue: "Not explicitly stored on Shopify product",
      message: "Title or description mentions used, refurbished, or open-box terms.",
      recommendation:
        "Google Merchant Center requires an explicit 'condition' attribute ('used' or 'refurbished') in your feed mapping when items are not brand new.",
      sourceReference: "Google Merchant Center: condition",
    });
  }

  return { findings, passedRuleCodes };
}
