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

  const [feedIssues, avgAgg, auditedCount] = await Promise.all([
    prisma.auditIssue.findMany({
      where: { shopId: shop.id, domain: "SHOPPING_FEED", status: "OPEN" },
      include: { product: { select: { id: true, title: true } } },
      orderBy: [{ severity: "asc" }, { detectedAt: "desc" }],
      take: 100,
    }),
    prisma.product.aggregate({
      where: { shopId: shop.id, deletedAt: null, lastAuditedAt: { not: null } },
      _avg: { feedScore: true },
    }),
    prisma.product.count({
      where: { shopId: shop.id, deletedAt: null, lastAuditedAt: { not: null } },
    }),
  ]);

  return {
    feedScore: auditedCount > 0 ? Math.round(avgAgg._avg.feedScore ?? 0) : null,
    auditedCount,
    feedIssues: feedIssues.map((i) => ({
      id: i.id,
      productId: i.product?.id ?? null,
      productTitle: i.product?.title ?? "Unknown",
      ruleCode: i.ruleCode,
      severity: i.severity,
      field: i.field,
      message: i.message,
      recommendation: i.recommendation,
    })),
  };
};

export default function FeedHealthPage() {
  const { feedScore, auditedCount, feedIssues } = useLoaderData<typeof loader>();
  const navigate = useNavigate();
  const critical = feedIssues.filter((i) => i.severity === "CRITICAL").length;
  const warning = feedIssues.filter((i) => i.severity === "WARNING").length;
  const recommendation = feedIssues.filter((i) => i.severity === "RECOMMENDATION").length;

  return (
    <s-page heading="Google Shopping Feed Audit" inlineSize="large">
      <s-button slot="primary-action" variant="primary" onClick={() => navigate("/app/issues")}>
        Fix Feed Issues
      </s-button>

      <div className="fp-page-canvas">
        <div className="fp-kpi-grid">
          <KpiCard
            label="Feed Readiness Score"
            value={feedScore !== null ? `${feedScore}%` : "—"}
            helperText={`${auditedCount} audited product(s)`}
            badgeLabel={
              feedScore === null ? "Pending" : feedScore >= 80 ? "Ready" : "Needs Attention"
            }
            badgeTone={feedScore === null ? "neutral" : feedScore >= 80 ? "passed" : "warning"}
          />
          <KpiCard
            label="Critical Feed Blockers"
            value={critical}
            badgeTone={critical > 0 ? "critical" : "passed"}
            badgeLabel="Mandatory / Invalid"
          />
          <KpiCard
            label="Conditional Warnings"
            value={warning}
            helperText="Brand, GTIN/MPN, editorial checks"
          />
          <KpiCard
            label="Recommendations"
            value={recommendation}
            helperText="Category taxonomy, availability"
          />
        </div>

        <div className="fp-callout">
          <h4 className="fp-callout-title">Google Merchant Center Specification Note</h4>
          Validations check documented attributes including title, description, link, image_link,
          price, availability, brand, GS1 GTIN check digits, MPN, condition, and category. GTIN is
          validated conditionally (never marked universally mandatory). Diagnostics do not guarantee
          Merchant Center approval.
        </div>

        <DataTableShell
          toolbar={
            <div>
              <h3 className="fp-card-title">Shopping Feed Diagnostics ({feedIssues.length})</h3>
              <p className="fp-card-subtitle">
                Distinguishes missing attributes from invalid formats (such as GS1 check-digit
                errors)
              </p>
            </div>
          }
          isEmpty={feedIssues.length === 0}
          emptyTitle="No open Google Shopping feed issues"
          emptyDescription="Run an audit from Overview after syncing products to validate Google Merchant Center attributes."
        >
          <table className="fp-data-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Attribute</th>
                <th>Severity</th>
                <th>Diagnosis</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {feedIssues.map((issue) => (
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
                  <td style={{ fontFamily: "monospace", fontSize: "0.75rem" }}>{issue.field}</td>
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
