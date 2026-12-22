import { useEffect } from "react";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import prisma from "../db.server";
import {
  DataTableShell,
  formatSeverityLabel,
  KpiCard,
  StatusBadge,
  statusToTone,
} from "../components/ui";
import { requireShopContext } from "../services/auth/tenant.server";
import { evaluateStoreHealth } from "../services/audit/store-engine";
import { syncStoreHealthSnapshot } from "../services/sync/catalog-sync.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { shop } = await requireShopContext(request);

  const [totalProducts, auditedProducts, criticalProducts, avgAgg] = await Promise.all([
    prisma.product.count({ where: { shopId: shop.id, deletedAt: null } }),
    prisma.product.count({
      where: { shopId: shop.id, deletedAt: null, lastAuditedAt: { not: null } },
    }),
    prisma.product.count({
      where: { shopId: shop.id, deletedAt: null, auditStatus: "CRITICAL" },
    }),
    prisma.product.aggregate({
      where: { shopId: shop.id, deletedAt: null, lastAuditedAt: { not: null } },
      _avg: { overallScore: true },
    }),
  ]);

  const report = evaluateStoreHealth({
    shopDomain: shop.shopDomain,
    name: shop.name,
    email: shop.email,
    currencyCode: shop.currencyCode,
    presentmentCurrencies: shop.presentmentCurrencies,
    primaryDomain: shop.primaryDomain,
    storeHealthJson: (shop.storeHealthJson as never) ?? null,
    productStats: {
      totalProducts,
      auditedProducts,
      criticalProducts,
      avgOverallScore: Math.round(avgAgg._avg.overallScore ?? 0),
    },
  });

  return {
    shopDomain: shop.shopDomain,
    currencyCode: shop.currencyCode,
    presentmentCurrencies: shop.presentmentCurrencies,
    report,
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin, shop } = await requireShopContext(request);

  try {
    await syncStoreHealthSnapshot(shop.id, admin);
    return {
      ok: true,
      message: "Refreshed store policies, shipping profiles, and domain configuration.",
    };
  } catch (error) {
    if (error instanceof Response) throw error;
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Failed to refresh store health snapshot.",
    };
  }
};

export default function StoreHealthPage() {
  const { shopDomain, currencyCode, presentmentCurrencies, report } =
    useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const shopify = useAppBridge();

  const isRefreshing = fetcher.state !== "idle";

  useEffect(() => {
    if (fetcher.data?.message) {
      shopify.toast.show(fetcher.data.message);
    }
  }, [fetcher.data, shopify]);

  return (
    <s-page heading="Store Health Diagnostics" inlineSize="large">
      <s-button
        slot="primary-action"
        variant="primary"
        onClick={() => fetcher.submit({}, { method: "POST" })}
        {...(isRefreshing ? { loading: true } : {})}
      >
        Refresh Store Snapshot
      </s-button>

      <div className="fp-page-canvas">
        {fetcher.data && !fetcher.data.ok ? (
          <s-banner tone="critical" heading="Refresh failed">
            {fetcher.data.message}
          </s-banner>
        ) : null}

        <div className="fp-kpi-grid">
          <KpiCard
            label="Verifiable Store Health"
            value={`${report.score}%`}
            helperText="Based on verifiable Shopify configuration checks"
            badgeTone={report.score >= 80 ? "passed" : "warning"}
            badgeLabel={report.score >= 80 ? "Healthy" : "Review Needed"}
          />
          <KpiCard
            label="Store Domain"
            value={shopDomain}
            helperText={`Currency: ${currencyCode}`}
          />
          <KpiCard
            label="Presentment Currencies"
            value={presentmentCurrencies.length || 1}
            helperText={presentmentCurrencies.join(", ") || currencyCode}
          />
          <KpiCard
            label="Last Store Check"
            value={
              report.lastFetchedAt ? new Date(report.lastFetchedAt).toLocaleDateString() : "Never"
            }
            helperText={
              report.lastFetchedAt
                ? new Date(report.lastFetchedAt).toLocaleTimeString()
                : "Click Refresh Store Snapshot"
            }
          />
        </div>

        <s-banner tone="warning" heading="Verification Boundary">
          FeedPilot verifies whether policy content, shipping profiles, and primary domains exist in
          Shopify. Presence of a policy URL or text does not guarantee legal compliance or Google
          Merchant Center approval.
        </s-banner>

        <DataTableShell
          toolbar={
            <div>
              <h3 className="fp-card-title">Store-Level Diagnostic Checks</h3>
              <p className="fp-card-subtitle">
                Distinguishes automated Shopify API checks from manual compliance checks
              </p>
            </div>
          }
        >
          <table className="fp-data-table">
            <thead>
              <tr>
                <th>Check</th>
                <th>Verification</th>
                <th>Status</th>
                <th>Findings &amp; Guidance</th>
              </tr>
            </thead>
            <tbody>
              {report.checks.map((check) => (
                <tr key={check.code}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{check.title}</div>
                    <div style={{ color: "var(--fp-secondary)", fontSize: "0.75rem" }}>
                      {check.summary}
                    </div>
                  </td>
                  <td>
                    <StatusBadge tone={check.autoVerifiable ? "info" : "neutral"}>
                      {check.autoVerifiable ? "Auto-verified" : "Manual review"}
                    </StatusBadge>
                  </td>
                  <td>
                    <StatusBadge tone={statusToTone(check.status)}>
                      {formatSeverityLabel(check.status)}
                    </StatusBadge>
                  </td>
                  <td>
                    <div>{check.details}</div>
                    {check.recommendation ? (
                      <div
                        style={{ color: "var(--fp-secondary)", fontSize: "0.75rem", marginTop: 4 }}
                      >
                        {check.recommendation}
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      </div>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
