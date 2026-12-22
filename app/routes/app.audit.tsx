import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Link, useLoaderData, useNavigate } from "react-router";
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

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { shop } = await requireShopContext(request);

  const [seoIssues, seoRules, avgAgg, auditedCount] = await Promise.all([
    prisma.auditIssue.findMany({
      where: { shopId: shop.id, domain: "SEO", status: "OPEN" },
      include: { product: { select: { id: true, title: true } } },
      orderBy: [{ severity: "asc" }, { detectedAt: "desc" }],
      take: 100,
    }),
    prisma.auditRule.findMany({ where: { domain: "SEO" }, orderBy: { code: "asc" } }),
    prisma.product.aggregate({
      where: { shopId: shop.id, deletedAt: null, lastAuditedAt: { not: null } },
      _avg: { seoScore: true },
    }),
    prisma.product.count({
      where: { shopId: shop.id, deletedAt: null, lastAuditedAt: { not: null } },
    }),
  ]);

  return {
    seoScore: auditedCount > 0 ? Math.round(avgAgg._avg.seoScore ?? 0) : null,
    auditedCount,
    seoRules,
    seoIssues: seoIssues.map((i) => ({
      id: i.id,
      productId: i.product?.id ?? null,
      productTitle: i.product?.title ?? "Unknown",
      ruleCode: i.ruleCode,
      severity: i.severity,
      message: i.message,
      recommendation: i.recommendation,
    })),
  };
};

export default function SeoAuditPage() {
  const { seoScore, auditedCount, seoRules, seoIssues } = useLoaderData<typeof loader>();
  const navigate = useNavigate();
  const critical = seoIssues.filter((i) => i.severity === "CRITICAL").length;
  const warnings = seoIssues.filter((i) => i.severity === "WARNING").length;

  return (
    <s-page heading="Product SEO Audit" inlineSize="large">
      <s-button slot="primary-action" variant="primary" onClick={() => navigate("/app/issues")}>
        Open Bulk Fix Console
      </s-button>

      <div className="fp-page-canvas">
        <div className="fp-kpi-grid">
          <KpiCard
            label="Catalog SEO Score"
            value={seoScore !== null ? `${seoScore}%` : "—"}
            helperText={`${auditedCount} audited product(s)`}
            badgeTone={seoScore === null ? "neutral" : seoScore >= 80 ? "passed" : "warning"}
            badgeLabel={seoScore === null ? "Pending" : seoScore >= 80 ? "Healthy" : "Needs SEO"}
          />
          <KpiCard
            label="Critical SEO Issues"
            value={critical}
            badgeTone={critical > 0 ? "critical" : "passed"}
            badgeLabel={critical > 0 ? "Action Needed" : "Clean"}
          />
          <KpiCard
            label="SEO Warnings"
            value={warnings}
            helperText="Duplicates, thin copy, missing alt text"
          />
          <KpiCard
            label="Evaluated SEO Rules"
            value={seoRules.length || 10}
            helperText="Best practices separated from hard rules"
          />
        </div>

        <div className="fp-callout">
          <h4 className="fp-callout-title">SEO Guidance Standard</h4>
          Title and description character guidelines represent search-snippet readability best
          practices, not rigid search ranking rules.
        </div>

        <DataTableShell
          toolbar={
            <div>
              <h3 className="fp-card-title">Open SEO Findings ({seoIssues.length})</h3>
              <p className="fp-card-subtitle">
                Click any product to review and apply safe GraphQL updates
              </p>
            </div>
          }
          isEmpty={seoIssues.length === 0}
          emptyTitle="No open SEO issues"
          emptyDescription="Sync and audit your catalog from Overview to detect SEO improvements."
        >
          <table className="fp-data-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Severity</th>
                <th>Finding</th>
                <th>Recommended Action</th>
              </tr>
            </thead>
            <tbody>
              {seoIssues.map((issue) => (
                <tr key={issue.id}>
                  <td>
                    {issue.productId ? (
                      <Link className="fp-link" to={`/app/products/${issue.productId}`}>
                        {issue.productTitle}
                      </Link>
                    ) : (
                      issue.productTitle
                    )}
                  </td>
                  <td>
                    <StatusBadge tone={statusToTone(issue.severity)}>
                      {formatSeverityLabel(issue.severity)}
                    </StatusBadge>
                  </td>
                  <td>{issue.message}</td>
                  <td style={{ color: "var(--fp-secondary)" }}>{issue.recommendation}</td>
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
