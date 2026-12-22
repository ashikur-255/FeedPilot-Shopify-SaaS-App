import type { StatusTone } from "./StatusBadge";

export function formatDomainLabel(domain: string): string {
  switch (domain) {
    case "SHOPPING_FEED":
      return "Shopping Feed";
    case "SEO":
      return "SEO";
    case "STORE_HEALTH":
      return "Store Health";
    default:
      return domain;
  }
}

export function formatSeverityLabel(severity: string): string {
  switch (severity) {
    case "CRITICAL":
      return "Critical";
    case "WARNING":
      return "Warning";
    case "RECOMMENDATION":
      return "Recommendation";
    case "PASSED":
      return "Passed";
    case "MANUAL_VERIFICATION_REQUIRED":
      return "Manual Review";
    default:
      return severity;
  }
}

export function formatAuditStatusLabel(status: string): string {
  switch (status) {
    case "CRITICAL":
      return "Critical";
    case "NEEDS_ATTENTION":
      return "Needs Attention";
    case "PASSED":
      return "Passed";
    case "PENDING":
      return "Pending";
    case "COMPLETED":
      return "Completed";
    case "FAILED":
      return "Failed";
    case "RUNNING":
      return "Running";
    case "PARTIAL_FAILURE":
      return "Partial Failure";
    case "PROCESSED":
      return "Processed";
    case "RECEIVED":
      return "Received";
    case "DUPLICATE":
      return "Duplicate";
    default:
      return status;
  }
}

export function formatActorLabel(actor: string): string {
  switch (actor) {
    case "MERCHANT":
      return "Merchant";
    case "BULK_FIX":
      return "Bulk Fix";
    case "WEBHOOK":
      return "Webhook";
    case "SYSTEM":
      return "System";
    case "MANUAL":
      return "Manual";
    default:
      return actor;
  }
}

export function statusToTone(status: string): StatusTone {
  switch (status) {
    case "CRITICAL":
    case "FAILED":
      return "critical";
    case "WARNING":
    case "NEEDS_ATTENTION":
    case "PARTIAL_FAILURE":
    case "RUNNING":
      return "warning";
    case "RECOMMENDATION":
    case "RECEIVED":
    case "MANUAL":
      return "recommendation";
    case "PASSED":
    case "COMPLETED":
    case "PROCESSED":
    case "ACTIVE":
      return "passed";
    default:
      return "neutral";
  }
}

const FIELD_LABELS: Record<string, string> = {
  seoTitle: "SEO Meta Title",
  seoDescription: "SEO Meta Description",
  description: "Product Description",
  descriptionHtml: "Product Description",
  descriptionText: "Product Description",
  handle: "URL Handle",
  productType: "Product Type",
  vendor: "Brand / Vendor",
  images: "Product Images",
  image: "Product Image",
  imageAltText: "Image Alt Text",
  "image.altText": "Image Alt Text",
  altText: "Image Alt Text",
  barcode: "GTIN / Barcode",
  gtin: "GTIN / Barcode",
  sku: "MPN / SKU",
  mpn: "MPN / SKU",
  identifiers: "GTIN / MPN",
  "variant.identifiers": "GTIN / MPN",
  category: "Product Category",
  categoryName: "Product Category",
  price: "Price",
  currencyCode: "Currency",
  availability: "Availability",
  title: "Product Title",
  onlineStoreUrl: "Product URL",
};

export function formatFieldLabel(field: string): string {
  if (!field) return "—";
  if (FIELD_LABELS[field]) return FIELD_LABELS[field];
  return field
    .replace(/[._-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}
