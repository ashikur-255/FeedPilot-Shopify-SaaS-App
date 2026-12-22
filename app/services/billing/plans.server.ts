import type { PlanTier } from "@prisma/client";
import prisma from "../../db.server";
import { executeShopifyGraphql, type AdminGraphqlClient } from "../shopify/client.server";
import { APP_SUBSCRIPTION_CREATE_MUTATION } from "../shopify/mutations.server";
import { CURRENT_APP_SUBSCRIPTIONS_QUERY } from "../shopify/queries.server";

export interface PlanDefinition {
  tier: PlanTier;
  name: string;
  priceMonthlyUsd: number;
  productLimit: number;
  allowBulkFix: boolean;
  allowAutoMonitoring: boolean;
  allowPdfExport: boolean;
  description: string;
  features: string[];
}

export const PLAN_CATALOG: Record<PlanTier, PlanDefinition> = {
  FREE: {
    tier: "FREE",
    name: "Free Starter",
    priceMonthlyUsd: 0,
    productLimit: 50,
    allowBulkFix: false,
    allowAutoMonitoring: false,
    allowPdfExport: false,
    description: "Essential SEO and Google Shopping diagnostics for smaller catalogs.",
    features: [
      "Audit up to 50 products",
      "10-point SEO health diagnostics",
      "Google Merchant Center attribute validation",
      "Single-product safe edit with diff preview",
      "CSV issue export",
    ],
  },
  PRO: {
    tier: "PRO",
    name: "Pro",
    priceMonthlyUsd: 29,
    productLimit: 2500,
    allowBulkFix: true,
    allowAutoMonitoring: true,
    allowPdfExport: true,
    description:
      "Built for growing stores needing bulk fixes, PDF reports, and webhook monitoring.",
    features: [
      "Audit up to 2,500 products",
      "Bulk SEO & identifier editing with diff preview",
      "Automated webhook product re-auditing",
      "Executive PDF & CSV audit reports",
      "Priority email diagnostics alerts",
    ],
  },
  BUSINESS: {
    tier: "BUSINESS",
    name: "Business",
    priceMonthlyUsd: 79,
    productLimit: 25000,
    allowBulkFix: true,
    allowAutoMonitoring: true,
    allowPdfExport: true,
    description: "Enterprise catalog capacity with bulk query sync and priority support.",
    features: [
      "Audit up to 25,000 products",
      "Shopify Bulk Operations catalog ingestion",
      "Full bulk editing & retry pipeline",
      "Complete historical trend & PDF reporting",
      "Priority support",
    ],
  },
};

export async function getShopPlanEntitlements(shopId: string): Promise<PlanDefinition> {
  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    include: {
      subscriptions: {
        where: { status: "ACTIVE" },
        orderBy: { updatedAt: "desc" },
        take: 1,
      },
    },
  });

  const activeTier = shop?.subscriptions[0]?.planTier ?? shop?.planTier ?? "FREE";
  return PLAN_CATALOG[activeTier];
}

export async function createShopifySubscription(
  shopId: string,
  tier: PlanTier,
  returnUrl: string,
  admin: AdminGraphqlClient,
): Promise<{ confirmationUrl: string | null; plan: PlanDefinition }> {
  const plan = PLAN_CATALOG[tier];

  if (tier === "FREE") {
    await prisma.$transaction([
      prisma.subscription.updateMany({
        where: { shopId, status: "ACTIVE" },
        data: { status: "CANCELLED" },
      }),
      prisma.subscription.create({
        data: {
          shopId,
          planTier: "FREE",
          status: "ACTIVE",
          testMode: true,
          productLimit: plan.productLimit,
        },
      }),
      prisma.shop.update({
        where: { id: shopId },
        data: { planTier: "FREE" },
      }),
    ]);

    return { confirmationUrl: null, plan };
  }

  // Never charge real money unless explicitly configured for live production billing
  const isTestMode = process.env.SHOPIFY_BILLING_LIVE !== "true";

  const { data } = await executeShopifyGraphql<{
    appSubscriptionCreate: {
      appSubscription: { id: string; name: string; status: string; test: boolean } | null;
      confirmationUrl: string | null;
      userErrors: Array<{ field?: string[]; message: string }>;
    };
  }>(admin, APP_SUBSCRIPTION_CREATE_MUTATION, {
    name: `FeedPilot ${plan.name}`,
    returnUrl,
    test: isTestMode,
    replacementBehavior: "STANDARD",
    lineItems: [
      {
        plan: {
          appRecurringPricingDetails: {
            price: {
              amount: plan.priceMonthlyUsd,
              currencyCode: "USD",
            },
            interval: "EVERY_30_DAYS",
          },
        },
      },
    ],
  });

  const payload = data.appSubscriptionCreate;
  if (payload.userErrors.length > 0 || !payload.confirmationUrl || !payload.appSubscription) {
    throw new Error(
      payload.userErrors[0]?.message || "Unable to initialize Shopify subscription agreement.",
    );
  }

  await prisma.subscription.create({
    data: {
      shopId,
      planTier: tier,
      shopifySubscriptionId: payload.appSubscription.id,
      status: "PENDING",
      testMode: isTestMode,
      productLimit: plan.productLimit,
    },
  });

  return {
    confirmationUrl: payload.confirmationUrl,
    plan,
  };
}

export async function syncActiveSubscriptionsFromShopify(
  shopId: string,
  admin: AdminGraphqlClient,
) {
  const { data } = await executeShopifyGraphql<{
    currentAppInstallation: {
      activeSubscriptions: Array<{
        id: string;
        name: string;
        status: string;
        test: boolean;
        currentPeriodEnd: string | null;
      }>;
    };
  }>(admin, CURRENT_APP_SUBSCRIPTIONS_QUERY);

  const active = data.currentAppInstallation.activeSubscriptions[0];
  if (!active) return null;

  const tier: PlanTier = active.name.toUpperCase().includes("BUSINESS")
    ? "BUSINESS"
    : active.name.toUpperCase().includes("PRO")
      ? "PRO"
      : "FREE";

  const plan = PLAN_CATALOG[tier];

  await prisma.$transaction([
    prisma.subscription.updateMany({
      where: { shopId, status: "ACTIVE", shopifySubscriptionId: { not: active.id } },
      data: { status: "CANCELLED" },
    }),
    prisma.subscription.upsert({
      where: { shopifySubscriptionId: active.id },
      update: {
        status: "ACTIVE",
        planTier: tier,
        testMode: active.test,
        productLimit: plan.productLimit,
        currentPeriodEnd: active.currentPeriodEnd ? new Date(active.currentPeriodEnd) : null,
      },
      create: {
        shopId,
        planTier: tier,
        shopifySubscriptionId: active.id,
        status: "ACTIVE",
        testMode: active.test,
        productLimit: plan.productLimit,
        currentPeriodEnd: active.currentPeriodEnd ? new Date(active.currentPeriodEnd) : null,
      },
    }),
    prisma.shop.update({
      where: { id: shopId },
      data: { planTier: tier },
    }),
  ]);

  return plan;
}
