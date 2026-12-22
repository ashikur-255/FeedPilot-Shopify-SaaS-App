import { describe, expect, it } from "vitest";
import { evaluateStoreHealth } from "../../app/services/audit/store-engine";

describe("Store Health Engine", () => {
  it("evaluates verifiable checks and explicitly marks legal/GMC compliance as manual review", () => {
    const report = evaluateStoreHealth({
      shopDomain: "demo.myshopify.com",
      name: "Demo Store",
      email: "owner@example.com",
      currencyCode: "USD",
      presentmentCurrencies: ["USD", "CAD"],
      primaryDomain: "https://demo.myshopify.com",
      storeHealthJson: {
        fetchedAt: "2026-12-22T00:00:00.000Z",
        policies: [
          {
            id: "1",
            type: "REFUND_POLICY",
            title: "Refund Policy",
            url: "https://demo.myshopify.com/policies/refund-policy",
            hasBody: true,
            bodyLength: 450,
          },
          {
            id: "2",
            type: "PRIVACY_POLICY",
            title: "Privacy Policy",
            url: "https://demo.myshopify.com/policies/privacy-policy",
            hasBody: true,
            bodyLength: 800,
          },
          {
            id: "3",
            type: "TERMS_OF_SERVICE",
            title: "Terms",
            url: "https://demo.myshopify.com/policies/terms-of-service",
            hasBody: true,
            bodyLength: 900,
          },
          {
            id: "4",
            type: "SHIPPING_POLICY",
            title: "Shipping",
            url: "https://demo.myshopify.com/policies/shipping-policy",
            hasBody: true,
            bodyLength: 300,
          },
        ],
        deliveryProfiles: [
          {
            id: "dp_1",
            name: "General Profile",
            isDefault: true,
            zones: [{ name: "US", methods: [{ id: "m1", name: "Standard", active: true }] }],
          },
        ],
      },
      productStats: {
        totalProducts: 10,
        auditedProducts: 10,
        criticalProducts: 0,
        avgOverallScore: 95,
      },
    });

    expect(report.score).toBe(100);
    const manualCheck = report.checks.find((c) => c.code === "STORE_POLICY_COMPLIANCE_MANUAL");
    expect(manualCheck?.autoVerifiable).toBe(false);
    expect(manualCheck?.status).toBe("MANUAL_VERIFICATION_REQUIRED");
  });
});
