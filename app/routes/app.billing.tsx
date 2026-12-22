import { useEffect } from "react";
import type { PlanTier } from "@prisma/client";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import prisma from "../db.server";
import { KpiCard, StatusBadge } from "../components/ui";
import { requireShopContext } from "../services/auth/tenant.server";
import {
  createShopifySubscription,
  getShopPlanEntitlements,
  PLAN_CATALOG,
  syncActiveSubscriptionsFromShopify,
} from "../services/billing/plans.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin, shop } = await requireShopContext(request);
  const url = new URL(request.url);

  if (url.searchParams.get("charge_id")) {
    try {
      await syncActiveSubscriptionsFromShopify(shop.id, admin);
    } catch {
      // Non-fatal if Shopify subscription lookup fails during local testing
    }
  }

  const [currentPlan, totalProducts] = await Promise.all([
    getShopPlanEntitlements(shop.id),
    prisma.product.count({ where: { shopId: shop.id, deletedAt: null } }),
  ]);

  return {
    currentPlan,
    totalProducts,
    plans: Object.values(PLAN_CATALOG),
    billingLive: process.env.SHOPIFY_BILLING_LIVE === "true",
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin, shop } = await requireShopContext(request);
  const formData = await request.formData();
  const tier = String(formData.get("tier") ?? "FREE") as PlanTier;

  if (!["FREE", "PRO", "BUSINESS"].includes(tier)) {
    return { ok: false, message: "Invalid plan selection." };
  }

  try {
    const appUrl = (process.env.SHOPIFY_APP_URL || new URL(request.url).origin).replace(/\/$/, "");
    const returnUrl = `${appUrl}/app/billing`;
    const result = await createShopifySubscription(shop.id, tier, returnUrl, admin);

    return {
      ok: true,
      confirmationUrl: result.confirmationUrl,
      message: result.confirmationUrl
        ? `Redirecting to Shopify to approve ${result.plan.name} (test mode)...`
        : `Switched to ${result.plan.name}.`,
    };
  } catch (error) {
    if (error instanceof Response) throw error;
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Unable to update subscription.",
    };
  }
};

export default function BillingPage() {
  const { currentPlan, totalProducts, plans, billingLive } = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const shopify = useAppBridge();

  const isSubmitting = fetcher.state !== "idle";

  useEffect(() => {
    if (fetcher.data?.confirmationUrl) {
      window.open(fetcher.data.confirmationUrl, "_top");
    } else if (fetcher.data?.message) {
      shopify.toast.show(fetcher.data.message);
    }
  }, [fetcher.data, shopify]);

  return (
    <s-page heading="Plans & Billing" inlineSize="large">
      <div className="fp-page-canvas">
        {fetcher.data && !fetcher.data.ok ? (
          <s-banner tone="critical" heading="Billing error">
            {fetcher.data.message}
          </s-banner>
        ) : null}

        <div className="fp-kpi-grid">
          <KpiCard
            label="Active Plan"
            value={currentPlan.name}
            badgeLabel={billingLive ? "Live Billing" : "Test Mode"}
            badgeTone={billingLive ? "passed" : "info"}
          />
          <KpiCard
            label="Product Audit Usage"
            value={`${Math.min(totalProducts, currentPlan.productLimit)} / ${currentPlan.productLimit}`}
            helperText={`${totalProducts} synced products in catalog`}
          />
          <KpiCard
            label="Bulk Fix Access"
            value={currentPlan.allowBulkFix ? "Included" : "Upgrade Required"}
            badgeTone={currentPlan.allowBulkFix ? "passed" : "neutral"}
            badgeLabel={currentPlan.allowBulkFix ? "Unlocked" : "Pro+"}
          />
          <KpiCard
            label="PDF Reports"
            value={currentPlan.allowPdfExport ? "Included" : "CSV Only"}
            badgeTone={currentPlan.allowPdfExport ? "passed" : "neutral"}
            badgeLabel={currentPlan.allowPdfExport ? "Unlocked" : "Pro+"}
          />
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
            gap: 16,
          }}
        >
          {plans.map((plan) => {
            const isCurrent = plan.tier === currentPlan.tier;
            return (
              <section
                key={plan.tier}
                className="fp-card"
                style={{ display: "flex", flexDirection: "column", gap: 14 }}
              >
                <div
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
                >
                  <h3 className="fp-card-title">{plan.name}</h3>
                  {isCurrent ? <StatusBadge tone="passed">Current</StatusBadge> : null}
                </div>
                <div style={{ fontSize: "1.625rem", fontWeight: 700 }} className="fp-tabular">
                  ${plan.priceMonthlyUsd}
                  <span
                    style={{ fontSize: "0.8125rem", fontWeight: 400, color: "var(--fp-secondary)" }}
                  >
                    /month
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: "0.8125rem", color: "var(--fp-secondary)" }}>
                  {plan.description}
                </p>
                <ul
                  style={{
                    margin: 0,
                    paddingLeft: 18,
                    fontSize: "0.8125rem",
                    display: "grid",
                    gap: 6,
                    flexGrow: 1,
                  }}
                >
                  {plan.features.map((feat) => (
                    <li key={feat}>{feat}</li>
                  ))}
                </ul>
                <button
                  type="button"
                  className={isCurrent ? "fp-btn fp-btn-secondary" : "fp-btn fp-btn-primary"}
                  disabled={isCurrent || isSubmitting}
                  onClick={() => fetcher.submit({ tier: plan.tier }, { method: "POST" })}
                >
                  {isCurrent
                    ? "Active Plan"
                    : plan.tier === "FREE"
                      ? "Switch to Free"
                      : `Select ${plan.name} (Test)`}
                </button>
              </section>
            );
          })}
        </div>
      </div>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
