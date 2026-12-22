import { useMemo, useState } from "react";
import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Form, Link, useLoaderData, useSearchParams } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Download,
  FileBarChart2,
  FileText,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import prisma from "../db.server";
import {
  DataTableShell,
  KpiCard,
  StatusBadge,
  formatAuditStatusLabel,
  formatDomainLabel,
  formatFieldLabel,
  formatSeverityLabel,
  statusToTone,
} from "../components/ui";
import { requireShopContext } from "../services/auth/tenant.server";
import { getShopPlanEntitlements } from "../services/billing/plans.server";
import { getReportDataset, type ReportType } from "../services/reports/reports.server";

const REPORT_TABS: Array<{ id: ReportType; label: string; description: string }> = [
  {
    id: "OVERALL_HEALTH",
    label: "Overall Health",
    description: "All open SEO and Google Shopping feed diagnostics across your catalog.",
  },
  {
    id: "PRODUCT_SEO",
    label: "Product SEO",
    description: "Meta titles, meta descriptions, URL handles, copy, images, and alt text.",
  },
  {
    id: "SHOPPING_FEED",
    label: "Shopping Feed",
    description: "Google Merchant Center attribute checks, pricing, identifiers, and categories.",
  },
  {
    id: "MISSING_ATTRIBUTES",
    label: "Missing Attributes",
    description: "Missing SEO titles, descriptions, brand, product type, GTIN/MPN, and categories.",
  },
  {
    id: "PRODUCT_ISSUES",
    label: "Product Issues",
    description: "Per-product issue ledger ordered by severity for prioritization.",
  },
  {
    id: "AUDIT_HISTORY",
    label: "Audit History",
    description: "Completed and historical catalog audit runs with score snapshots.",
  },
];

const PAGE_SIZE = 25;

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { shop } = await requireShopContext(request);
  const url = new URL(request.url);

  const reportType = (url.searchParams.get("reportType") || "OVERALL_HEALTH") as ReportType;
  const severity = (url.searchParams.get("severity") || "ALL") as never;
  const productId = url.searchParams.get("productId") || "";
  const dateFrom = url.searchParams.get("dateFrom") || "";
  const dateTo = url.searchParams.get("dateTo") || "";

  const [dataset, entitlements, products] = await Promise.all([
    getReportDataset(shop.id, {
      reportType,
      severity,
      productId: productId || undefined,
      dateFrom,
      dateTo,
    }),
    getShopPlanEntitlements(shop.id),
    prisma.product.findMany({
      where: { shopId: shop.id, deletedAt: null },
      select: { id: true, title: true },
      orderBy: { title: "asc" },
      take: 200,
    }),
  ]);

  const exportParams = new URLSearchParams({
    reportType,
    severity,
    ...(productId ? { productId } : {}),
    ...(dateFrom ? { dateFrom } : {}),
    ...(dateTo ? { dateTo } : {}),
  });

  return {
    filters: { reportType, severity, productId, dateFrom, dateTo },
    allowPdfExport: entitlements.allowPdfExport,
    products,
    dataset: {
      shopDomain: dataset.shopDomain,
      latestAudit: dataset.latestAudit
        ? {
            overallScore: dataset.latestAudit.overallScore,
            seoScore: dataset.latestAudit.seoScore,
            feedScore: dataset.latestAudit.feedScore,
            auditedProducts: dataset.latestAudit.auditedProducts,
          }
        : null,
      historicalAudits: dataset.historicalAudits.map((a) => ({
        id: a.id,
        triggerType: a.triggerType,
        status: a.status,
        auditedProducts: a.auditedProducts,
        overallScore: a.overallScore,
        seoScore: a.seoScore,
        feedScore: a.feedScore,
        criticalCount: a.criticalCount,
        warningCount: a.warningCount,
        startedAt: a.startedAt.toISOString(),
      })),
      rows: dataset.rows,
    },
    csvUrl: `/app/reports/export?format=csv&${exportParams.toString()}`,
    pdfUrl: `/app/reports/export?format=pdf&${exportParams.toString()}`,
  };
};

export default function ReportsPage() {
  const { filters, allowPdfExport, products, dataset, csvUrl, pdfUrl } =
    useLoaderData<typeof loader>();
  const [searchParams, setSearchParams] = useSearchParams();
  const shopify = useAppBridge();
  const [exporting, setExporting] = useState<"csv" | "pdf" | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);

  const isHistory = filters.reportType === "AUDIT_HISTORY";
  const activeTab = REPORT_TABS.find((t) => t.id === filters.reportType) ?? REPORT_TABS[0];

  const hasActiveFilters =
    filters.severity !== "ALL" ||
    Boolean(filters.productId) ||
    Boolean(filters.dateFrom) ||
    Boolean(filters.dateTo) ||
    Boolean(searchQuery.trim());

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return dataset.rows;
    return dataset.rows.filter(
      (row) =>
        row.productTitle.toLowerCase().includes(q) ||
        row.handle.toLowerCase().includes(q) ||
        row.field.toLowerCase().includes(q) ||
        formatFieldLabel(row.field).toLowerCase().includes(q) ||
        row.message.toLowerCase().includes(q) ||
        row.recommendation.toLowerCase().includes(q),
    );
  }, [dataset.rows, searchQuery]);

  const severityBreakdown = useMemo(() => {
    let critical = 0;
    let warning = 0;
    let recommendation = 0;
    for (const row of filteredRows) {
      if (row.severity === "CRITICAL") critical += 1;
      else if (row.severity === "WARNING") warning += 1;
      else recommendation += 1;
    }
    return { critical, warning, recommendation };
  }, [filteredRows]);

  const totalItems = isHistory ? dataset.historicalAudits.length : filteredRows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const endIdx = Math.min(startIdx + PAGE_SIZE, totalItems);

  const visibleRows = isHistory ? [] : filteredRows.slice(startIdx, endIdx);
  const visibleAudits = isHistory ? dataset.historicalAudits.slice(startIdx, endIdx) : [];

  const selectReportTab = (nextType: ReportType) => {
    const next = new URLSearchParams(searchParams);
    next.set("reportType", nextType);
    setPage(1);
    setSearchParams(next);
  };

  const resetFilters = () => {
    setSearchQuery("");
    setPage(1);
    setSearchParams({ reportType: filters.reportType });
  };

  const triggerAuthenticatedExport = async (format: "csv" | "pdf", url: string) => {
    setExporting(format);
    setExportError(null);
    try {
      // App Bridge injects session-token Authorization headers on same-origin fetch() calls inside Shopify Admin.
      const response = await fetch(url);
      if (!response.ok) {
        const message = await response.text();
        throw new Error(message || `Export failed (${response.status})`);
      }
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      const dateStamp = new Date().toISOString().slice(0, 10);
      anchor.href = objectUrl;
      anchor.download = `feedpilot-${filters.reportType.toLowerCase()}-${dateStamp}.${format}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
      shopify.toast.show(`${format.toUpperCase()} report downloaded`);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Failed to export report.");
    } finally {
      setExporting(null);
    }
  };

  const latest = dataset.latestAudit;

  return (
    <s-page heading="Audit Reports & Exports" inlineSize="large">
      <s-button
        slot="primary-action"
        variant="primary"
        onClick={() => triggerAuthenticatedExport("csv", csvUrl)}
        {...(exporting === "csv" ? { loading: true } : {})}
      >
        Export CSV
      </s-button>
      {allowPdfExport ? (
        <s-button
          slot="secondary-actions"
          variant="secondary"
          onClick={() => triggerAuthenticatedExport("pdf", pdfUrl)}
          {...(exporting === "pdf" ? { loading: true } : {})}
        >
          Download PDF Report
        </s-button>
      ) : null}

      <div className="fp-page-canvas">
        {exportError ? (
          <s-banner tone="critical" heading="Export failed">
            {exportError}
          </s-banner>
        ) : null}

        <div className="fp-kpi-grid">
          <KpiCard
            label="Latest Overall Score"
            value={latest ? `${latest.overallScore}%` : "—"}
            helperText={
              latest ? `Across ${latest.auditedProducts} audited products` : "No completed audits"
            }
            badgeLabel={latest ? (latest.overallScore >= 80 ? "Healthy" : "Review") : "Pending"}
            badgeTone={latest ? (latest.overallScore >= 80 ? "passed" : "warning") : "neutral"}
            icon={<Activity size={14} />}
          />
          <KpiCard
            label="Latest SEO Score"
            value={latest ? `${latest.seoScore}%` : "—"}
            helperText="Meta titles, descriptions, handles & alt text"
            badgeLabel={latest ? `${latest.seoScore}/100` : "Pending"}
            badgeTone={latest ? (latest.seoScore >= 80 ? "passed" : "warning") : "neutral"}
            icon={<CheckCircle2 size={14} />}
          />
          <KpiCard
            label="Latest Feed Score"
            value={latest ? `${latest.feedScore}%` : "—"}
            helperText="Google Merchant Center attribute rules"
            badgeLabel={latest ? (latest.feedScore >= 80 ? "Ready" : "Needs Work") : "Pending"}
            badgeTone={latest ? (latest.feedScore >= 80 ? "passed" : "warning") : "neutral"}
            icon={<ShieldCheck size={14} />}
          />
          <KpiCard
            label={isHistory ? "Historical Audit Runs" : "Matching Report Rows"}
            value={totalItems.toLocaleString()}
            helperText={
              isHistory
                ? "Stored catalog audit snapshots"
                : `${severityBreakdown.critical} critical · ${severityBreakdown.warning} warnings · ${severityBreakdown.recommendation} tips`
            }
            badgeLabel={
              isHistory
                ? `${dataset.historicalAudits.length} Runs`
                : severityBreakdown.critical > 0
                  ? `${severityBreakdown.critical} Critical`
                  : "0 Critical"
            }
            badgeTone={isHistory ? "info" : severityBreakdown.critical > 0 ? "critical" : "passed"}
            icon={<FileBarChart2 size={14} />}
          />
        </div>

        <DataTableShell
          header={
            <div className="fp-report-tabs" role="tablist" aria-label="Report type">
              {REPORT_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  className="fp-report-tab"
                  aria-selected={filters.reportType === tab.id}
                  onClick={() => selectReportTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          }
          toolbar={
            <div style={{ display: "grid", gap: 12, width: "100%" }}>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                }}
              >
                <div>
                  <h3 className="fp-card-title">{activeTab.label} Report</h3>
                  <p className="fp-card-subtitle">{activeTab.description}</p>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                  <button
                    type="button"
                    className="fp-btn fp-btn-secondary fp-btn-inline"
                    disabled={exporting !== null}
                    onClick={() => triggerAuthenticatedExport("csv", csvUrl)}
                  >
                    <Download size={14} />
                    {exporting === "csv" ? "Exporting..." : "Export CSV"}
                  </button>
                  {allowPdfExport ? (
                    <button
                      type="button"
                      className="fp-btn fp-btn-secondary fp-btn-inline"
                      disabled={exporting !== null}
                      onClick={() => triggerAuthenticatedExport("pdf", pdfUrl)}
                    >
                      <FileText size={14} />
                      {exporting === "pdf" ? "Generating..." : "Download PDF"}
                    </button>
                  ) : (
                    <Link className="fp-btn fp-btn-ghost fp-btn-inline" to="/app/billing">
                      <FileText size={14} /> PDF Export (Pro)
                    </Link>
                  )}
                </div>
              </div>

              <Form
                method="get"
                onSubmit={() => setPage(1)}
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 8,
                  width: "100%",
                  alignItems: "center",
                }}
              >
                <input type="hidden" name="reportType" value={filters.reportType} />
                {!isHistory ? (
                  <>
                    <input
                      className="fp-input"
                      type="search"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setPage(1);
                      }}
                      placeholder="Search product, field, or issue..."
                      aria-label="Search report rows"
                      style={{ flex: "1 1 200px", maxWidth: 260 }}
                    />
                    <select
                      className="fp-select"
                      name="severity"
                      defaultValue={filters.severity}
                      aria-label="Filter by severity"
                      style={{ width: "auto" }}
                    >
                      <option value="ALL">All Severities</option>
                      <option value="CRITICAL">Critical</option>
                      <option value="WARNING">Warning</option>
                      <option value="RECOMMENDATION">Recommendation</option>
                    </select>
                    <select
                      className="fp-select"
                      name="productId"
                      defaultValue={filters.productId}
                      aria-label="Filter by product"
                      style={{ width: "auto", maxWidth: 220 }}
                    >
                      <option value="">All Products</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                  </>
                ) : null}
                <input
                  className="fp-input"
                  type="date"
                  name="dateFrom"
                  defaultValue={filters.dateFrom}
                  aria-label="From date"
                  style={{ width: "auto" }}
                />
                <input
                  className="fp-input"
                  type="date"
                  name="dateTo"
                  defaultValue={filters.dateTo}
                  aria-label="To date"
                  style={{ width: "auto" }}
                />
                <button type="submit" className="fp-btn fp-btn-primary fp-btn-inline">
                  Apply Filters
                </button>
                {hasActiveFilters ? (
                  <button
                    type="button"
                    className="fp-btn fp-btn-ghost fp-btn-inline"
                    onClick={resetFilters}
                  >
                    <RotateCcw size={13} /> Reset
                  </button>
                ) : null}
              </Form>
            </div>
          }
          isEmpty={totalItems === 0}
          emptyTitle="No report records matched"
          emptyDescription="Run a catalog audit or adjust your search, date, or severity filters."
          footer={
            totalItems > 0 ? (
              <>
                <span>
                  Showing {startIdx + 1}–{endIdx} of {totalItems.toLocaleString()} matching{" "}
                  {isHistory ? "audit runs" : "rows"} · CSV/PDF exports include all matching rows
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <button
                    type="button"
                    className="fp-btn fp-btn-secondary fp-btn-inline"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  <span className="fp-tabular">
                    Page {safePage} of {totalPages}
                  </span>
                  <button
                    type="button"
                    className="fp-btn fp-btn-secondary fp-btn-inline"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next
                  </button>
                </div>
              </>
            ) : undefined
          }
        >
          {isHistory ? (
            <table className="fp-data-table">
              <thead>
                <tr>
                  <th>Started At</th>
                  <th>Trigger</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Audited</th>
                  <th style={{ textAlign: "right" }}>Overall</th>
                  <th style={{ textAlign: "right" }}>SEO / Feed</th>
                  <th style={{ textAlign: "right" }}>Critical / Warnings</th>
                </tr>
              </thead>
              <tbody>
                {visibleAudits.map((audit) => (
                  <tr key={audit.id}>
                    <td style={{ fontWeight: 500 }}>
                      {new Date(audit.startedAt).toLocaleString()}
                    </td>
                    <td style={{ color: "var(--fp-secondary)" }}>
                      {formatAuditStatusLabel(audit.triggerType)}
                    </td>
                    <td>
                      <StatusBadge tone={statusToTone(audit.status)}>
                        {formatAuditStatusLabel(audit.status)}
                      </StatusBadge>
                    </td>
                    <td className="fp-tabular" style={{ textAlign: "right" }}>
                      {audit.auditedProducts}
                    </td>
                    <td className="fp-tabular" style={{ textAlign: "right", fontWeight: 600 }}>
                      {audit.overallScore}%
                    </td>
                    <td
                      className="fp-tabular"
                      style={{ textAlign: "right", color: "var(--fp-secondary)" }}
                    >
                      {audit.seoScore}% / {audit.feedScore}%
                    </td>
                    <td className="fp-tabular" style={{ textAlign: "right" }}>
                      {audit.criticalCount} / {audit.warningCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="fp-data-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Domain</th>
                  <th>Severity</th>
                  <th>Field</th>
                  <th>Issue &amp; Recommendation</th>
                  <th style={{ textAlign: "right" }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row, idx) => (
                  <tr key={`${row.ruleCode}-${row.productId ?? row.handle}-${startIdx + idx}`}>
                    <td>
                      {row.productId ? (
                        <Link className="fp-link" to={`/app/products/${row.productId}`}>
                          {row.productTitle}
                        </Link>
                      ) : (
                        <span style={{ fontWeight: 500 }}>{row.productTitle}</span>
                      )}
                      {row.handle ? (
                        <div style={{ color: "var(--fp-secondary)", fontSize: "0.75rem" }}>
                          /{row.handle}
                        </div>
                      ) : null}
                    </td>
                    <td style={{ color: "var(--fp-secondary)", whiteSpace: "nowrap" }}>
                      {formatDomainLabel(row.domain)}
                    </td>
                    <td>
                      <StatusBadge tone={statusToTone(row.severity)}>
                        {formatSeverityLabel(row.severity)}
                      </StatusBadge>
                    </td>
                    <td>
                      <span className="fp-field-tag">{formatFieldLabel(row.field)}</span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 500 }}>{row.message}</div>
                      {row.recommendation ? (
                        <div
                          style={{
                            color: "var(--fp-secondary)",
                            fontSize: "0.75rem",
                            marginTop: 2,
                          }}
                        >
                          {row.recommendation}
                        </div>
                      ) : null}
                    </td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      {row.productId ? (
                        <Link
                          className="fp-header-link"
                          to={`/app/products/${row.productId}`}
                          style={{ justifyContent: "flex-end" }}
                        >
                          Fix <ArrowRight size={13} />
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </DataTableShell>
      </div>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
