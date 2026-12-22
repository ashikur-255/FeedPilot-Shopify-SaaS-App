import type {
  AuditDomain,
  IssueSeverity,
  ProductAuditStatus,
  RequirementType,
} from "@prisma/client";

export interface AuditRuleDefinition {
  code: string;
  domain: AuditDomain;
  severity: IssueSeverity;
  requirementType: RequirementType;
  title: string;
  description: string;
  sourceUrl?: string;
  autoFixable: boolean;
}

export interface AuditInputVariant {
  id: string;
  shopifyVariantId: string;
  title: string;
  sku: string;
  barcode: string;
  price: number;
  compareAtPrice: number | null;
  currencyCode: string;
  inventoryQuantity: number;
  availableForSale: boolean;
}

export interface AuditInputImage {
  id: string;
  url: string;
  altText: string;
  width: number | null;
  height: number | null;
}

export interface AuditInputProduct {
  id: string;
  shopifyProductId: string;
  title: string;
  handle: string;
  descriptionText: string;
  productType: string;
  vendor: string;
  status: string;
  seoTitle: string;
  seoDescription: string;
  categoryGid: string | null;
  categoryName: string | null;
  onlineStoreUrl: string | null;
  totalInventory: number;
  variants: AuditInputVariant[];
  images: AuditInputImage[];
}

export interface AuditFinding {
  ruleCode: string;
  domain: AuditDomain;
  severity: IssueSeverity;
  requirementType: RequirementType;
  field: string;
  variantId?: string | null;
  currentValue?: string | null;
  message: string;
  recommendation: string;
  sourceReference?: string;
}

export interface ProductAuditOutcome {
  seoScore: number;
  feedScore: number;
  overallScore: number;
  auditStatus: ProductAuditStatus;
  findings: AuditFinding[];
  passedRuleCodes: string[];
}

export interface StoreCheckItem {
  code: string;
  category: "configuration" | "policies" | "shipping" | "currency" | "catalog";
  title: string;
  status: "PASSED" | "WARNING" | "CRITICAL" | "MANUAL_VERIFICATION_REQUIRED";
  autoVerifiable: boolean;
  summary: string;
  details: string;
  recommendation?: string;
}
