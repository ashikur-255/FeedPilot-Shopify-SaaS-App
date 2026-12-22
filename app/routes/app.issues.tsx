import { useEffect, useState } from "react";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Form, Link, useFetcher, useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import prisma from "../db.server";
import {
  DataTableShell,
  StatusBadge,
  formatAuditStatusLabel,
  formatDomainLabel,
  formatSeverityLabel,
  statusToTone,
} from "../components/ui";
import { requireShopContext } from "../services/auth/tenant.server";
import {
  executeBulkProductFix,
  previewBulkProductFix,
  retryFailedBulkOperation,
  type BulkFixItemResult,
  type BulkFixPreviewItem,
  type BulkFixRequest,
} from "../services/bulk-fix/bulk-fix.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { shop } = await requireShopContext(request);
  const url = new URL(request.url);
  const domain = url.searchParams.get("domain") || "ALL";
  const severity = url.searchParams.get("severity") || "ALL";

  const [issues, recentBulkOps] = await Promise.all([
    prisma.auditIssue.findMany({
      where: {
        shopId: shop.id,
        status: "OPEN",
        ...(domain !== "ALL" ? { domain: domain as never } : {}),
        ...(severity !== "ALL" ? { severity: severity as never } : {}),
      },
      include: { product: { select: { id: true, title: true } } },
      orderBy: [{ severity: "asc" }, { detectedAt: "desc" }],
      take: 150,
    }),
    prisma.bulkOperation.findMany({
      where: { shopId: shop.id, operationType: "BULK_FIX_MUTATION" },
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
  ]);

  return {
    filters: { domain, severity },
    issues: issues.map((i) => ({
      id: i.id,
      productId: i.product?.id ?? null,
      productTitle: i.product?.title ?? "Store",
      domain: i.domain,
      severity: i.severity,
      ruleCode: i.ruleCode,
      field: i.field,
      message: i.message,
      recommendation: i.recommendation,
    })),
    recentBulkOps: recentBulkOps.map((op) => ({
      id: op.id,
      status: op.status,
      totalItems: op.totalItems,
      successCount: op.successCount,
      failureCount: op.failureCount,
      createdAt: op.createdAt.toISOString(),
      results: (op.resultsJson as BulkFixItemResult[] | null) ?? [],
    })),
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin, shop } = await requireShopContext(request);
  const formData = await request.formData();
  const intent = String(formData.get("intent") ?? "");

  try {
    if (intent === "retry_bulk") {
      const opId = String(formData.get("bulkOperationId") ?? "");
      const retry = await retryFailedBulkOperation(shop.id, opId, admin);
      return {
        ok: true,
        type: "execute",
        message: `Retry finished: ${retry.bulkOperation.successCount} succeeded, ${retry.bulkOperation.failureCount} failed.`,
        results: retry.results,
      };
    }

    const productIds = Array.from(
      new Set(formData.getAll("productIds").map(String).filter(Boolean)),
    );
    const operation = String(formData.get("operation")) as BulkFixRequest["operation"];
    const value = String(formData.get("value") ?? "");

    if (intent === "preview") {
      const previews = await previewBulkProductFix(shop.id, { productIds, operation, value });
      return { ok: true, type: "preview", previews };
    }

    if (intent === "execute") {
      const execution = await executeBulkProductFix(
        shop.id,
        { productIds, operation, value },
        admin,
      );
      return {
        ok: true,
        type: "execute",
        message: `Bulk fix finished: ${execution.bulkOperation.successCount} updated, ${execution.bulkOperation.failureCount} failed.`,
        results: execution.results,
      };
    }

    return { ok: false, message: "Unsupported action." };
  } catch (error) {
    if (error instanceof Response) throw error;
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Bulk operation failed.",
    };
  }
};

export default function IssuesAndBulkFixPage() {
  const { filters, issues, recentBulkOps } = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const shopify = useAppBridge();

  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [operation, setOperation] = useState<BulkFixRequest["operation"]>(
    "SET_SEO_TITLE_FROM_TITLE",
  );
  const [value, setValue] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  const isBusy = fetcher.state !== "idle";

  useEffect(() => {
    if (fetcher.data && "message" in fetcher.data && fetcher.data.message) {
      shopify.toast.show(fetcher.data.message);
    }
  }, [fetcher.data, shopify]);

  const toggleProduct = (productId: string | null) => {
    if (!productId) return;
    setSelectedProductIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId],
    );
  };

  const previews: BulkFixPreviewItem[] =
    fetcher.data && "type" in fetcher.data && fetcher.data.type === "preview"
      ? (fetcher.data.previews ?? [])
      : [];

  const submitBulk = (intent: "preview" | "execute") => {
    const fd = new FormData();
    fd.set("intent", intent);
    fd.set("operation", operation);
    fd.set("value", value);
    selectedProductIds.forEach((id) => fd.append("productIds", id));
    fetcher.submit(fd, { method: "POST" });
  };

  return (
    <s-page heading="Issues Explorer & Bulk Fix" inlineSize="large">
      <div className="fp-page-canvas">
        {fetcher.data && !fetcher.data.ok && "message" in fetcher.data ? (
          <s-banner tone="critical" heading="Bulk fix error">
            {fetcher.data.message}
          </s-banner>
        ) : null}

        <section className="fp-card">
          <div className="fp-card-header">
            <div>
              <h3 className="fp-card-title">
                Bulk Fix Builder ({selectedProductIds.length} unique product(s) selected)
              </h3>
              <p className="fp-card-subtitle">
                Select issues below, preview diffs, confirm, and apply safely via Shopify GraphQL
              </p>
            </div>
            {selectedProductIds.length > 0 ? (
              <s-button variant="tertiary" onClick={() => setSelectedProductIds([])}>
                Clear selection
              </s-button>
            ) : null}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
            <select
              className="fp-select"
              aria-label="Bulk fix action"
              value={operation}
              onChange={(e) => {
                setOperation(e.target.value as BulkFixRequest["operation"]);
                setConfirmed(false);
              }}
              style={{ width: "auto", minWidth: 260 }}
            >
              <option value="SET_SEO_TITLE_FROM_TITLE">
                Populate SEO Title from Product Title
              </option>
              <option value="SET_SEO_DESCRIPTION_FROM_BODY">
                Populate SEO Description from Body
              </option>
              <option value="SET_VENDOR">Set Brand / Vendor</option>
              <option value="SET_PRODUCT_TYPE">Set Product Type</option>
              <option value="CLEAR_INVALID_BARCODES">Clear Invalid GS1 Barcodes</option>
            </select>

            <input
              className="fp-input"
              type="text"
              placeholder="Optional suffix or field value"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              style={{ width: "auto", minWidth: 220 }}
            />

            <s-button
              disabled={selectedProductIds.length === 0 || isBusy}
              onClick={() => submitBulk("preview")}
            >
              Preview Changes
            </s-button>
          </div>

          {previews.length > 0 ? (
            <div style={{ marginTop: 14, display: "grid", gap: 10 }}>
              <div
                style={{
                  maxHeight: 220,
                  overflowY: "auto",
                  border: "1px solid var(--fp-border)",
                  borderRadius: 8,
                  padding: 10,
                }}
              >
                {previews.map((item) => (
                  <div
                    key={item.productId}
                    style={{
                      fontSize: "0.8125rem",
                      padding: "6px 0",
                      borderBottom: "1px solid var(--fp-border)",
                    }}
                  >
                    <strong>{item.title}</strong> ({item.field}): &ldquo;
                    {item.currentValue || "empty"}
                    &rdquo; → <strong>&ldquo;{item.proposedValue || "empty"}&rdquo;</strong>
                    {!item.willChange ? " (no change)" : ""}
                  </div>
                ))}
              </div>
              <label
                style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.8125rem" }}
              >
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                I confirm applying these updates in Shopify Admin.
              </label>
              <div>
                <s-button
                  variant="primary"
                  disabled={!confirmed || isBusy}
                  onClick={() => submitBulk("execute")}
                >
                  Execute Bulk Update
                </s-button>
              </div>
            </div>
          ) : null}
        </section>

        <DataTableShell
          toolbar={
            <Form
              method="get"
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 10,
                alignItems: "center",
                width: "100%",
              }}
            >
              <select
                className="fp-select"
                name="domain"
                defaultValue={filters.domain}
                style={{ width: "auto" }}
              >
                <option value="ALL">All Domains</option>
                <option value="SEO">SEO</option>
                <option value="SHOPPING_FEED">Shopping Feed</option>
              </select>
              <select
                className="fp-select"
                name="severity"
                defaultValue={filters.severity}
                style={{ width: "auto" }}
              >
                <option value="ALL">All Severities</option>
                <option value="CRITICAL">Critical</option>
                <option value="WARNING">Warning</option>
                <option value="RECOMMENDATION">Recommendation</option>
              </select>
              <s-button type="submit" variant="secondary">
                Filter Issues
              </s-button>
            </Form>
          }
          isEmpty={issues.length === 0}
          emptyTitle="No matching open issues"
          emptyDescription="Great work! No open issues match the selected filters."
        >
          <table className="fp-data-table">
            <thead>
              <tr>
                <th>Select</th>
                <th>Product</th>
                <th>Domain</th>
                <th>Severity</th>
                <th>Issue</th>
                <th>Recommendation</th>
              </tr>
            </thead>
            <tbody>
              {issues.map((issue) => (
                <tr key={issue.id}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Select ${issue.productTitle}`}
                      checked={Boolean(
                        issue.productId && selectedProductIds.includes(issue.productId),
                      )}
                      disabled={!issue.productId}
                      onChange={() => toggleProduct(issue.productId)}
                    />
                  </td>
                  <td>
                    {issue.productId ? (
                      <Link className="fp-link" to={`/app/products/${issue.productId}`}>
                        {issue.productTitle}
                      </Link>
                    ) : (
                      issue.productTitle
                    )}
                  </td>
                  <td>{formatDomainLabel(issue.domain)}</td>
                  <td>
                    <StatusBadge tone={statusToTone(issue.severity)}>
                      {formatSeverityLabel(issue.severity)}
                    </StatusBadge>
                  </td>
                  <td>{issue.message}</td>
                  <td>{issue.recommendation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>

        <DataTableShell
          toolbar={
            <div>
              <h3 className="fp-card-title">Recent Bulk Fix Runs</h3>
              <p className="fp-card-subtitle">
                Partial-failure tracking with one-click retry for failed items
              </p>
            </div>
          }
          isEmpty={recentBulkOps.length === 0}
          emptyTitle="No bulk edits executed yet"
          emptyDescription="Confirmed bulk operations and their per-product results appear here."
        >
          <table className="fp-data-table">
            <thead>
              <tr>
                <th>Run Time</th>
                <th>Status</th>
                <th>Results</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {recentBulkOps.map((op) => (
                <tr key={op.id}>
                  <td>{new Date(op.createdAt).toLocaleString()}</td>
                  <td>
                    <StatusBadge tone={statusToTone(op.status)}>
                      {formatAuditStatusLabel(op.status)}
                    </StatusBadge>
                  </td>
                  <td className="fp-tabular">
                    {op.successCount} succeeded · {op.failureCount} failed (of {op.totalItems})
                  </td>
                  <td>
                    {op.failureCount > 0 ? (
                      <s-button
                        variant="secondary"
                        onClick={() =>
                          fetcher.submit(
                            { intent: "retry_bulk", bulkOperationId: op.id },
                            { method: "POST" },
                          )
                        }
                      >
                        Retry Failed
                      </s-button>
                    ) : (
                      "—"
                    )}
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
