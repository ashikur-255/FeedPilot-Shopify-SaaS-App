import type { StoreCheckItem } from "./types";

export interface StoreHealthSnapshotInput {
  shopDomain: string;
  name: string | null;
  email: string | null;
  currencyCode: string;
  presentmentCurrencies: string[];
  primaryDomain: string | null;
  storeHealthJson: {
    fetchedAt?: string;
    policies?: Array<{
      id: string;
      type: string;
      title: string;
      url: string;
      hasBody: boolean;
      bodyLength: number;
    }>;
    deliveryProfiles?: Array<{
      id: string;
      name: string;
      isDefault: boolean;
      zones: Array<{
        name: string;
        methods: Array<{ id: string; name: string; active: boolean }>;
      }>;
    }>;
  } | null;
  productStats: {
    totalProducts: number;
    auditedProducts: number;
    criticalProducts: number;
    avgOverallScore: number;
  };
}

export interface StoreHealthReport {
  score: number;
  checks: StoreCheckItem[];
  lastFetchedAt: string | null;
}

/**
 * Evaluates verifiable Shopify store health signals and explicitly flags checks
 * that require manual merchant verification (e.g., legal adequacy of policies or GMC verification).
 */
export function evaluateStoreHealth(input: StoreHealthSnapshotInput): StoreHealthReport {
  const checks: StoreCheckItem[] = [];
  const snapshot = input.storeHealthJson;
  const policies = snapshot?.policies ?? [];
  const profiles = snapshot?.deliveryProfiles ?? [];

  // 1. Store identity & primary HTTPS domain
  const hasHttpsDomain = Boolean(input.primaryDomain && input.primaryDomain.startsWith("https://"));
  checks.push({
    code: "STORE_PRIMARY_DOMAIN",
    category: "configuration",
    title: "Primary Storefront Domain & HTTPS",
    status: hasHttpsDomain ? "PASSED" : "WARNING",
    autoVerifiable: true,
    summary: hasHttpsDomain
      ? `Primary storefront domain resolved (${input.primaryDomain}).`
      : "Primary HTTPS storefront domain could not be verified.",
    details: input.primaryDomain
      ? `Configured primary domain: ${input.primaryDomain}`
      : "Run a catalog/store sync to inspect primary domain metadata.",
    recommendation: hasHttpsDomain
      ? undefined
      : "Confirm your primary domain uses HTTPS in Shopify Admin > Settings > Domains.",
  });

  // 2. Refund / Return Policy presence (NOT legal compliance!)
  const refundPolicy = policies.find((p) => p.type === "REFUND_POLICY");
  checks.push({
    code: "STORE_REFUND_POLICY_PRESENCE",
    category: "policies",
    title: "Return & Refund Policy Content",
    status: refundPolicy?.hasBody ? "PASSED" : "CRITICAL",
    autoVerifiable: true,
    summary: refundPolicy?.hasBody
      ? `Refund policy published (${refundPolicy.bodyLength} chars).`
      : "Refund/return policy is missing or empty.",
    details: refundPolicy?.url
      ? `Policy URL: ${refundPolicy.url}. Note: Presence of policy text does not prove legal or Google Merchant Center policy compliance.`
      : "No published refund policy was found via Shopify Legal Policies API.",
    recommendation:
      "Ensure your return window, return shipping costs, and refund processing timelines are clearly stated and match Google Merchant Center settings.",
  });

  // 3. Privacy Policy & Terms of Service
  const privacyPolicy = policies.find((p) => p.type === "PRIVACY_POLICY");
  const termsPolicy = policies.find((p) => p.type === "TERMS_OF_SERVICE");
  const hasCorePolicies = Boolean(privacyPolicy?.hasBody && termsPolicy?.hasBody);
  checks.push({
    code: "STORE_LEGAL_POLICIES",
    category: "policies",
    title: "Privacy Policy & Terms of Service Presence",
    status: hasCorePolicies ? "PASSED" : "WARNING",
    autoVerifiable: true,
    summary: hasCorePolicies
      ? "Both Privacy Policy and Terms of Service contain published content."
      : "Privacy Policy and/or Terms of Service appear incomplete.",
    details: `Privacy Policy: ${privacyPolicy?.hasBody ? "Present" : "Missing"}; Terms of Service: ${termsPolicy?.hasBody ? "Present" : "Missing"}.`,
    recommendation: hasCorePolicies
      ? undefined
      : "Configure Privacy Policy and Terms of Service in Shopify Admin > Settings > Policies.",
  });

  // 4. Shipping Configuration & Shipping Policy
  const totalMethods = profiles.reduce(
    (sum, p) =>
      sum + p.zones.reduce((zSum, z) => zSum + z.methods.filter((m) => m.active).length, 0),
    0,
  );
  const shippingPolicy = policies.find((p) => p.type === "SHIPPING_POLICY");
  checks.push({
    code: "STORE_SHIPPING_READINESS",
    category: "shipping",
    title: "Shipping Profiles & Delivery Methods",
    status: totalMethods > 0 ? "PASSED" : "WARNING",
    autoVerifiable: true,
    summary:
      totalMethods > 0
        ? `${profiles.length} delivery profile(s) with ${totalMethods} active shipping rate method(s).`
        : "No active delivery profile methods detected.",
    details: `Shipping policy text: ${shippingPolicy?.hasBody ? "Present" : "Not set"}.`,
    recommendation:
      totalMethods > 0
        ? "Verify that rates and handling times configured in Shopify match your Google Merchant Center shipping settings."
        : "Configure shipping zones and active rates in Shopify Admin > Settings > Shipping and delivery.",
  });

  // 5. Currency consistency
  const hasCurrency = Boolean(input.currencyCode);
  checks.push({
    code: "STORE_CURRENCY_CONSISTENCY",
    category: "currency",
    title: "Store Base & Presentment Currencies",
    status: hasCurrency ? "PASSED" : "WARNING",
    autoVerifiable: true,
    summary: `Store base currency: ${input.currencyCode} (${input.presentmentCurrencies.length || 1} presentment currency/currencies enabled).`,
    details:
      input.presentmentCurrencies.length > 0
        ? `Enabled presentment currencies: ${input.presentmentCurrencies.join(", ")}`
        : "Only base store currency active.",
  });

  // 6. Catalog Health Summary
  const { totalProducts, auditedProducts, criticalProducts, avgOverallScore } = input.productStats;
  checks.push({
    code: "STORE_CATALOG_QUALITY",
    category: "catalog",
    title: "Catalog Audit Health",
    status: auditedProducts === 0 ? "WARNING" : criticalProducts > 0 ? "WARNING" : "PASSED",
    autoVerifiable: true,
    summary:
      auditedProducts === 0
        ? "No products audited yet."
        : `${auditedProducts}/${totalProducts} products audited; average score ${avgOverallScore}/100 (${criticalProducts} with critical issues).`,
    details: "Calculated directly from stored FeedPilot catalog audit diagnostics.",
  });

  // 7. Explicit Non-Auto-Verifiable Checks
  checks.push({
    code: "STORE_POLICY_COMPLIANCE_MANUAL",
    category: "policies",
    title: "Legal & Google Merchant Center Policy Compliance",
    status: "MANUAL_VERIFICATION_REQUIRED",
    autoVerifiable: false,
    summary: "Cannot be automatically verified by FeedPilot.",
    details:
      "Having a published policy URL or body does not guarantee compliance with Google Merchant Center misrepresentation policies, domain ownership verification, or local consumer laws.",
    recommendation:
      "Manually review checkout transparency, contact details (phone/email/physical address), and Google Merchant Center domain verification status.",
  });

  const verifiable = checks.filter((c) => c.autoVerifiable);
  const passedCount = verifiable.filter((c) => c.status === "PASSED").length;
  const score = verifiable.length > 0 ? Math.round((passedCount / verifiable.length) * 100) : 0;

  return {
    score,
    checks,
    lastFetchedAt: snapshot?.fetchedAt ?? null,
  };
}
