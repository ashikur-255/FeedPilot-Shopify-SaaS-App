import { useEffect } from "react";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Link, useFetcher, useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileBarChart2,
  Layers,
  RefreshCw,
  ShieldCheck,
  Store,
  Wrench,
} from "lucide-react";
import {
  IssueDistributionCard,
  ProductHealthTrendCard,
} from "../components/charts/DashboardCharts";
import {
  DataTableShell,
  EmptyState,
  formatActorLabel,
  formatAuditStatusLabel,
  formatDomainLabel,
  formatSeverityLabel,
  KpiCard,
  StatusBadge,
  statusToTone,
} from "../components/ui";
import { requireShopContext } from "../services/auth/tenant.server";
import { runShopAudit } from "../services/audit/runner.server";
import { getOverviewDashboardData } from "../services/dashboard/overview.server";
import { checkRateLimit } from "../services/security/rate-limit.server";
import { syncCatalogIncremental } from "../services/sync/catalog-sync.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { shop } = await requireShopContext(request);
  const dashboard = await getOverviewDashboardData(shop.id);
  return { dashboard };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin, shop } = await requireShopContext(request);

  if (!checkRateLimit(`dashboard:${shop.id}`, 10, 60_000)) {
    return { ok: false, message: "Rate limit reached. Please wait a moment before trying again." };
  }

  const formData = await request.formData();
  const intent = String(formData.get("intent") ?? "sync_and_audit");

  try {
    if (intent === "sync_only") {
      const syncResult = await syncCatalogIncremental(shop.id, admin, {
        batchSize: shop.appSetting?.syncBatchSize ?? 50,
      });
      return {
        ok: true,
        message: `Synced ${syncResult.syncedCount} product(s) from Shopify.`,
      };
    }

    if (intent === "audit_only") {
      const audit = await runShopAudit(shop.id, "MANUAL");
      return {
        ok: true,
        message: `Audited ${audit.auditedProducts} product(s). Overall score: ${audit.overallScore}/100.`,
      };
    }

    const syncResult = await syncCatalogIncremental(shop.id, admin, {
      batchSize: shop.appSetting?.syncBatchSize ?? 50,
    });
    const audit = await runShopAudit(shop.id, "MANUAL");

    return {
      ok: true,
      message: `Synced ${syncResult.syncedCount} product(s) and audited ${audit.auditedProducts} product(s) (${audit.overallScore}/100).`,
    };
  } catch (error) {
    if (error instanceof Response) throw error;
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Operation failed.",
    };
  }
};

export default function OverviewDashboardPage() {
  const { dashboard } = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const shopify = useAppBridge();

  const isBusy = fetcher.state !== "idle";

  useEffect(() => {
    if (fetcher.data?.message) {
      shopify.toast.show(fetcher.data.message);
    }
  }, [fetcher.data, shopify]);

  const { kpis } = dashboard;
  const hasProducts = kpis.totalProducts > 0;
  const hasAudits = kpis.auditedProducts > 0;

  return (
    <s-page heading="FeedPilot Overview" inlineSize="large">
      <s-button
        slot="primary-action"
        variant="primary"
        onClick={() => fetcher.submit({ intent: "sync_and_audit" }, { method: "POST" })}
        {...(isBusy ? { loading: true } : {})}
      >
        Sync &amp; Audit Catalog
      </s-button>
      <s-button
        slot="secondary-actions"
        onClick={() => fetcher.submit({ intent: "audit_only" }, { method: "POST" })}
        disabled={isBusy || !hasProducts}
      >
        Re-run Audit
      </s-button>

      <div className="fp-page-canvas">
        {fetcher.data && !fetcher.data.ok ? (
          <s-banner tone="critical" heading="Action failed">
            {fetcher.data.message}
          </s-banner>
        ) : null}

        <div className="fp-kpi-grid-5">
          <KpiCard
            label="Overall Store Health"
            value={`${kpis.storeHealthScore}%`}
            helperText="Policies, shipping, domain & catalog"
            badgeLabel={kpis.storeHealthScore >= 80 ? "Healthy" : "Review"}
            badgeTone={kpis.storeHealthScore >= 80 ? "passed" : "warning"}
            icon={<Activity size={14} />}
          />
          <KpiCard
            label="Feed Readiness Score"
            value={kpis.feedReadinessScore !== null ? `${kpis.feedReadinessScore}%` : "—"}
            helperText={
              hasAudits
                ? `Across ${kpis.auditedProducts} audited products`
                : "Run an audit to score"
            }
            badgeLabel={
              kpis.feedReadinessScore === null
                ? "Pending"
                : kpis.feedReadinessScore >= 80
                  ? "Ready"
                  : "Needs Work"
            }
            badgeTone={
              kpis.feedReadinessScore === null
                ? "neutral"
                : kpis.feedReadinessScore >= 80
                  ? "passed"
                  : "warning"
            }
            icon={<ShieldCheck size={14} />}
          />
          <KpiCard
            label="SEO Health Score"
            value={kpis.seoHealthScore !== null ? `${kpis.seoHealthScore}%` : "—"}
            helperText={
              hasAudits ? "Title, meta, handles, images & alt text" : "Run an audit to score"
            }
            badgeLabel={kpis.seoHealthScore === null ? "Pending" : `${kpis.seoHealthScore}/100`}
            badgeTone={
              kpis.seoHealthScore === null
                ? "neutral"
                : kpis.seoHealthScore >= 80
                  ? "passed"
                  : "warning"
            }
            icon={<CheckCircle2 size={14} />}
          />
          <KpiCard
            label="Catalog Coverage"
            value={`${kpis.auditedProducts} / ${kpis.totalProducts}`}
            helperText={
              kpis.totalProducts > dashboard.productLimit
                ? `${dashboard.planTier} limit: ${dashboard.productLimit} · ${kpis.passedProducts} passed`
                : `${kpis.passedProducts} passed products`
            }
            badgeLabel={`${kpis.totalProducts} synced`}
            badgeTone="info"
            icon={<Layers size={14} />}
          />
          <KpiCard
            label="Critical & Warnings"
            value={kpis.criticalIssues + kpis.warnings}
            helperText={`${kpis.criticalIssues} critical · ${kpis.warnings} warnings · ${kpis.recommendations} tips`}
            badgeLabel={kpis.criticalIssues > 0 ? `${kpis.criticalIssues} Critical` : "0 Critical"}
            badgeTone={kpis.criticalIssues > 0 ? "critical" : "passed"}
            icon={<AlertTriangle size={14} />}
          />
        </div>

        <div className="fp-chart-grid">
          <IssueDistributionCard
            dataByDomain={dashboard.issueDistributionByDomain}
            hasAudits={hasAudits}
          />

          <ProductHealthTrendCard data={dashboard.healthTrend} />
        </div>

        <div className="fp-two-col-grid">
          <div style={{ display: "grid", gap: 16, minWidth: 0 }}>
            <DataTableShell
              toolbar={
                <>
                  <div>
                    <h3 className="fp-card-title">Top Product Issues</h3>
                    <p className="fp-card-subtitle">
                      Most frequent open SEO and Shopping feed diagnostics
                    </p>
                  </div>
                  <Link className="fp-header-link" to="/app/issues">
                    Explore all issues <ArrowRight size={14} />
                  </Link>
                </>
              }
              isEmpty={dashboard.topIssues.length === 0}
              emptyTitle={hasAudits ? "No open issues detected" : "No audit results yet"}
              emptyDescription={
                hasAudits
                  ? "Every audited product passed all evaluated rules."
                  : "Click Sync & Audit Catalog to analyze your Shopify products."
              }
            >
              <table className="fp-data-table">
                <thead>
                  <tr>
                    <th>Rule</th>
                    <th>Domain</th>
                    <th>Severity</th>
                    <th style={{ textAlign: "right" }}>Affected</th>
                  </tr>
                </thead>
                <tbody>
                  {dashboard.topIssues.map((issue) => (
                    <tr key={issue.ruleCode}>
                      <td style={{ fontWeight: 500 }}>{issue.title}</td>
                      <td style={{ color: "var(--fp-secondary)" }}>
                        {formatDomainLabel(issue.domain)}
                      </td>
                      <td>
                        <StatusBadge tone={statusToTone(issue.severity)}>
                          {formatSeverityLabel(issue.severity)}
                        </StatusBadge>
                      </td>
                      <td className="fp-tabular" style={{ textAlign: "right", fontWeight: 600 }}>
                        {issue.count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataTableShell>

            <DataTableShell
              toolbar={
                <>
                  <div>
                    <h3 className="fp-card-title">Recently Audited Products</h3>
                    <p className="fp-card-subtitle">
                      Latest per-product SEO and Shopping feed scores
                    </p>
                  </div>
                  <Link className="fp-header-link" to="/app/products">
                    Manage products <ArrowRight size={14} />
                  </Link>
                </>
              }
              isEmpty={dashboard.recentAuditedProducts.length === 0}
              emptyTitle="No audited products yet"
              emptyDescription="Sync your Shopify catalog to inspect product scores and apply verified fixes."
              emptyAction={
                <button
                  type="button"
                  className="fp-btn fp-btn-primary"
                  style={{ width: "auto" }}
                  disabled={isBusy}
                  onClick={() => fetcher.submit({ intent: "sync_and_audit" }, { method: "POST" })}
                >
                  Sync &amp; Audit Catalog
                </button>
              }
            >
              <table className="fp-data-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th style={{ textAlign: "right" }}>SEO</th>
                    <th style={{ textAlign: "right" }}>Feed</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {dashboard.recentAuditedProducts.map((product) => (
                    <tr key={product.id}>
                      <td style={{ maxWidth: 360 }}>
                        <Link className="fp-link" to={`/app/products/${product.id}`}>
                          {product.title}
                        </Link>
                      </td>
                      <td className="fp-tabular" style={{ textAlign: "right" }}>
                        {product.seoScore}%
                      </td>
                      <td className="fp-tabular" style={{ textAlign: "right" }}>
                        {product.feedScore}%
                      </td>
                      <td>
                        <StatusBadge tone={statusToTone(product.auditStatus)}>
                          {formatAuditStatusLabel(product.auditStatus)}
                        </StatusBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataTableShell>
          </div>

          <aside style={{ display: "grid", gap: 16, minWidth: 0 }}>
            <section className="fp-card">
              <div className="fp-card-header">
                <div>
                  <h3 className="fp-card-title">Quick Actions</h3>
                  <p className="fp-card-subtitle">{dashboard.shopName}</p>
                </div>
                <RefreshCw size={15} color="#64748B" />
              </div>

              <div className="fp-action-stack">
                <button
                  type="button"
                  className="fp-btn fp-btn-primary"
                  disabled={isBusy}
                  onClick={() => fetcher.submit({ intent: "sync_and_audit" }, { method: "POST" })}
                >
                  <RefreshCw size={14} />
                  {isBusy ? "Syncing & Auditing..." : "Sync & Run Full Audit"}
                </button>
                <Link className="fp-btn fp-btn-secondary" to="/app/issues">
                  <Wrench size={14} />
                  Review &amp; Bulk Fix Issues
                </Link>
                <Link className="fp-btn fp-btn-secondary" to="/app/reports">
                  <FileBarChart2 size={14} />
                  Export CSV / PDF Reports
                </Link>
                <Link className="fp-btn fp-btn-ghost" to="/app/store-health">
                  <Store size={14} />
                  Inspect Store Health
                </Link>
              </div>

              <dl className="fp-kv-list" style={{ marginTop: 16 }}>
                <div className="fp-kv-row">
                  <dt className="fp-kv-label">Store Domain</dt>
                  <dd className="fp-kv-value">{dashboard.shopDomain}</dd>
                </div>
                <div className="fp-kv-row">
                  <dt className="fp-kv-label">Last Synced</dt>
                  <dd className="fp-kv-value">
                    {dashboard.lastSyncedAt
                      ? new Date(dashboard.lastSyncedAt).toLocaleString()
                      : "Never"}
                  </dd>
                </div>
                <div className="fp-kv-row">
                  <dt className="fp-kv-label">Active Plan</dt>
                  <dd className="fp-kv-value">
                    {dashboard.planTier} ({dashboard.productLimit} limit)
                  </dd>
                </div>
              </dl>
            </section>

            <section className="fp-card">
              <div className="fp-card-header">
                <div>
                  <h3 className="fp-card-title">Recent Activity</h3>
                  <p className="fp-card-subtitle">Verified product edits &amp; webhook events</p>
                </div>
              </div>
              {dashboard.recentActivities.length === 0 ? (
                <EmptyState
                  title="No activity yet"
                  description="Product edits and webhook updates appear here with full audit trails."
                />
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {dashboard.recentActivities.map((act) => (
                    <div
                      key={act.id}
                      style={{
                        borderBottom: "1px solid var(--fp-border)",
                        paddingBottom: 8,
                        fontSize: "0.8125rem",
                      }}
                    >
                      <div style={{ fontWeight: 600 }}>{act.productTitle}</div>
                      <div style={{ color: "var(--fp-secondary)" }}>
                        {act.action} ({act.field}) · {formatActorLabel(act.actorType)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <div className="fp-callout">
              <h4 className="fp-callout-title">Transparent Diagnostics</h4>
              Diagnostics reflect documented Shopify and Google Merchant Center requirements.
              FeedPilot never guarantees Merchant Center approval or ad visibility.
            </div>
          </aside>
        </div>
      </div>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
