import { useEffect, useState } from "react";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Form, Link, useFetcher, useLoaderData, useSearchParams } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import prisma from "../db.server";
import {
  DataTableShell,
  StatusBadge,
  formatAuditStatusLabel,
  statusToTone,
} from "../components/ui";
import { requireShopContext } from "../services/auth/tenant.server";
import { runShopAudit } from "../services/audit/runner.server";
import {
  executeBulkProductFix,
  previewBulkProductFix,
  type BulkFixPreviewItem,
  type BulkFixRequest,
} from "../services/bulk-fix/bulk-fix.server";
import { syncCatalogIncremental } from "../services/sync/catalog-sync.server";

const PAGE_SIZE = 20;

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { shop } = await requireShopContext(request);
  const url = new URL(request.url);

  const q = url.searchParams.get("q")?.trim() || "";
  const auditStatus = url.searchParams.get("auditStatus") || "ALL";
  const status = url.searchParams.get("status") || "ALL";
  const sort = url.searchParams.get("sort") || "updated_desc";
  const page = Math.max(1, Number(url.searchParams.get("page") || "1"));

  const where = {
    shopId: shop.id,
    deletedAt: null,
    ...(q
      ? {
          OR: [
            { title: { contains: q, mode: "insensitive" as const } },
            { vendor: { contains: q, mode: "insensitive" as const } },
            { productType: { contains: q, mode: "insensitive" as const } },
            { handle: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
    ...(auditStatus !== "ALL" ? { auditStatus: auditStatus as never } : {}),
    ...(status !== "ALL" ? { status } : {}),
  };

  const orderBy =
    sort === "score_asc"
      ? { overallScore: "asc" as const }
      : sort === "score_desc"
        ? { overallScore: "desc" as const }
        : sort === "title_asc"
          ? { title: "asc" as const }
          : { updatedAt: "desc" as const };

  const [totalCount, products] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where,
      orderBy,
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        variants: { orderBy: { position: "asc" }, take: 5 },
        images: { orderBy: { position: "asc" }, take: 1 },
        _count: { select: { variants: true } },
      },
    }),
  ]);

  return {
    products: products.map((p) => ({
      id: p.id,
      title: p.title,
      handle: p.handle,
      status: p.status,
      productType: p.productType,
      vendor: p.vendor,
      seoTitle: p.seoTitle,
      seoDescription: p.seoDescription,
      overallScore: p.overallScore,
      auditStatus: p.auditStatus,
      variantCount: p._count.variants,
      primaryImageUrl: p.images[0]?.url ?? null,
      primaryPrice: p.variants[0]
        ? `${Number(p.variants[0].price).toFixed(2)} ${p.variants[0].currencyCode}`
        : "—",
      primaryBarcode: p.variants[0]?.barcode ?? "",
      primarySku: p.variants[0]?.sku ?? "",
    })),
    pagination: {
      page,
      pageSize: PAGE_SIZE,
      totalCount,
      totalPages: Math.max(1, Math.ceil(totalCount / PAGE_SIZE)),
    },
    filters: { q, auditStatus, status, sort },
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin, shop } = await requireShopContext(request);
  const formData = await request.formData();
  const intent = String(formData.get("intent") ?? "");

  try {
    if (intent === "sync") {
      const syncResult = await syncCatalogIncremental(shop.id, admin);
      const audit = await runShopAudit(shop.id, "MANUAL");
      return {
        ok: true,
        type: "sync",
        message: `Synced ${syncResult.syncedCount} products and audited ${audit.auditedProducts}.`,
      };
    }

    if (intent === "preview_bulk" || intent === "execute_bulk") {
      const productIds = formData.getAll("productIds").map(String).filter(Boolean);
      const operation = String(formData.get("operation")) as BulkFixRequest["operation"];
      const value = String(formData.get("value") ?? "");

      if (intent === "preview_bulk") {
        const previews = await previewBulkProductFix(shop.id, { productIds, operation, value });
        return { ok: true, type: "preview", previews };
      }

      const execution = await executeBulkProductFix(
        shop.id,
        { productIds, operation, value },
        admin,
      );
      return {
        ok: true,
        type: "execute",
        message: `Bulk fix completed: ${execution.bulkOperation.successCount} updated, ${execution.bulkOperation.failureCount} failed.`,
        results: execution.results,
      };
    }

    return { ok: false, message: "Unsupported action." };
  } catch (error) {
    if (error instanceof Response) throw error;
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Operation failed.",
    };
  }
};

export default function ProductsPage() {
  const { products, pagination, filters } = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const [searchParams, setSearchParams] = useSearchParams();
  const shopify = useAppBridge();

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkOp, setBulkOp] = useState<BulkFixRequest["operation"]>("SET_SEO_TITLE_FROM_TITLE");
  const [bulkValue, setBulkValue] = useState("");
  const [confirmedBulk, setConfirmedBulk] = useState(false);

  const isBusy = fetcher.state !== "idle";

  useEffect(() => {
    if (fetcher.data && "message" in fetcher.data && fetcher.data.message) {
      shopify.toast.show(fetcher.data.message);
    }
  }, [fetcher.data, shopify]);

  const toggleAll = (checked: boolean) => {
    setSelectedIds(checked ? products.map((p) => p.id) : []);
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const previewItems: BulkFixPreviewItem[] =
    fetcher.data && "type" in fetcher.data && fetcher.data.type === "preview"
      ? (fetcher.data.previews ?? [])
      : [];

  const submitBulk = (intent: "preview_bulk" | "execute_bulk") => {
    const fd = new FormData();
    fd.set("intent", intent);
    fd.set("operation", bulkOp);
    fd.set("value", bulkValue);
    selectedIds.forEach((id) => fd.append("productIds", id));
    fetcher.submit(fd, { method: "POST" });
  };

  const goToPage = (nextPage: number) => {
    const next = new URLSearchParams(searchParams);
    next.set("page", String(nextPage));
    setSearchParams(next);
  };

  return (
    <s-page heading="Products Catalog" inlineSize="large">
      <s-button
        slot="primary-action"
        variant="primary"
        onClick={() => fetcher.submit({ intent: "sync" }, { method: "POST" })}
        {...(isBusy ? { loading: true } : {})}
      >
        Sync Products from Shopify
      </s-button>

      <div className="fp-page-canvas">
        {fetcher.data && !fetcher.data.ok && "message" in fetcher.data ? (
          <s-banner tone="critical" heading="Action failed">
            {fetcher.data.message}
          </s-banner>
        ) : null}

        {selectedIds.length > 0 ? (
          <div className="fp-card" style={{ marginBottom: 16 }}>
            <div className="fp-card-header">
              <div>
                <h3 className="fp-card-title">
                  Bulk Fix Selection ({selectedIds.length} product(s) selected)
                </h3>
                <p className="fp-card-subtitle">
                  Preview changes before writing to Shopify Admin GraphQL API
                </p>
              </div>
              <s-button variant="tertiary" onClick={() => setSelectedIds([])}>
                Clear selection
              </s-button>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
              <select
                className="fp-select"
                aria-label="Bulk operation"
                value={bulkOp}
                onChange={(e) => {
                  setBulkOp(e.target.value as BulkFixRequest["operation"]);
                  setConfirmedBulk(false);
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
                placeholder="Optional suffix or value"
                value={bulkValue}
                onChange={(e) => setBulkValue(e.target.value)}
                style={{ width: "auto", minWidth: 220 }}
              />

              <s-button
                onClick={() => submitBulk("preview_bulk")}
                {...(isBusy ? { loading: true } : {})}
              >
                Preview Diff
              </s-button>
            </div>

            {previewItems.length > 0 ? (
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
                  {previewItems.map((item) => (
                    <div
                      key={item.productId}
                      style={{
                        fontSize: "0.8125rem",
                        padding: "6px 0",
                        borderBottom: "1px solid var(--fp-border)",
                      }}
                    >
                      <strong>{item.title}</strong> ({item.field}):{" "}
                      <span style={{ color: "var(--fp-secondary)" }}>
                        &ldquo;{item.currentValue || "empty"}&rdquo;
                      </span>
                      {" -> "}
                      <span style={{ color: "var(--fp-primary)", fontWeight: 600 }}>
                        &ldquo;{item.proposedValue || "empty"}&rdquo;
                      </span>
                      {!item.willChange ? " (unchanged)" : ""}
                    </div>
                  ))}
                </div>
                <label
                  style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.8125rem" }}
                >
                  <input
                    type="checkbox"
                    checked={confirmedBulk}
                    onChange={(e) => setConfirmedBulk(e.target.checked)}
                  />
                  I reviewed the proposed values above and confirm updating these products in
                  Shopify.
                </label>
                <div>
                  <s-button
                    variant="primary"
                    disabled={!confirmedBulk || isBusy}
                    onClick={() => submitBulk("execute_bulk")}
                  >
                    Apply Confirmed Bulk Update
                  </s-button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        <DataTableShell
          toolbar={
            <Form
              method="get"
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 10,
                width: "100%",
                alignItems: "center",
              }}
            >
              <input
                className="fp-input"
                type="search"
                name="q"
                defaultValue={filters.q}
                placeholder="Search title, vendor, handle, type..."
                style={{ flex: "1 1 240px", width: "auto" }}
              />
              <select
                className="fp-select"
                name="auditStatus"
                defaultValue={filters.auditStatus}
                style={{ width: "auto" }}
              >
                <option value="ALL">All Audit States</option>
                <option value="CRITICAL">Critical</option>
                <option value="NEEDS_ATTENTION">Needs Attention</option>
                <option value="PASSED">Passed</option>
                <option value="PENDING">Pending</option>
              </select>
              <select
                className="fp-select"
                name="status"
                defaultValue={filters.status}
                style={{ width: "auto" }}
              >
                <option value="ALL">All Shopify Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="DRAFT">Draft</option>
                <option value="ARCHIVED">Archived</option>
              </select>
              <select
                className="fp-select"
                name="sort"
                defaultValue={filters.sort}
                style={{ width: "auto" }}
              >
                <option value="updated_desc">Recently Updated</option>
                <option value="score_asc">Lowest Score First</option>
                <option value="score_desc">Highest Score First</option>
                <option value="title_asc">Title A-Z</option>
              </select>
              <s-button type="submit" variant="secondary">
                Filter
              </s-button>
            </Form>
          }
          isEmpty={products.length === 0}
          emptyTitle="No synced products found"
          emptyDescription="Sync your Shopify catalog to inspect product SEO, variants, identifiers, and Google Shopping readiness."
          emptyAction={
            <s-button
              variant="primary"
              onClick={() => fetcher.submit({ intent: "sync" }, { method: "POST" })}
              {...(isBusy ? { loading: true } : {})}
            >
              Sync Products
            </s-button>
          }
          footer={
            <>
              <span>
                Page {pagination.page} of {pagination.totalPages} ({pagination.totalCount} total)
              </span>
              <div style={{ display: "flex", gap: 8 }}>
                <s-button
                  variant="secondary"
                  disabled={pagination.page <= 1}
                  onClick={() => goToPage(pagination.page - 1)}
                >
                  Previous
                </s-button>
                <s-button
                  variant="secondary"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => goToPage(pagination.page + 1)}
                >
                  Next
                </s-button>
              </div>
            </>
          }
        >
          <table className="fp-data-table">
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="Select all products on page"
                    checked={products.length > 0 && selectedIds.length === products.length}
                    onChange={(e) => toggleAll(e.target.checked)}
                  />
                </th>
                <th>Product</th>
                <th>Status</th>
                <th>Vendor / Type</th>
                <th>Price &amp; Variants</th>
                <th>SEO Title</th>
                <th>Identifier</th>
                <th>Audit</th>
              </tr>
            </thead>
            <tbody>
              {products.map((product) => (
                <tr key={product.id}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Select ${product.title}`}
                      checked={selectedIds.includes(product.id)}
                      onChange={() => toggleOne(product.id)}
                    />
                  </td>
                  <td>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      {product.primaryImageUrl ? (
                        <img
                          src={product.primaryImageUrl}
                          alt={product.title}
                          width={38}
                          height={38}
                          style={{
                            borderRadius: 6,
                            objectFit: "cover",
                            border: "1px solid var(--fp-border)",
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            width: 38,
                            height: 38,
                            borderRadius: 6,
                            background: "var(--fp-background)",
                            border: "1px solid var(--fp-border)",
                          }}
                        />
                      )}
                      <div>
                        <Link className="fp-link" to={`/app/products/${product.id}`}>
                          {product.title}
                        </Link>
                        <div style={{ color: "var(--fp-secondary)", fontSize: "0.75rem" }}>
                          /{product.handle}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <StatusBadge tone={statusToTone(product.status)}>
                      {formatAuditStatusLabel(product.status)}
                    </StatusBadge>
                  </td>
                  <td>
                    <div>{product.vendor || "—"}</div>
                    <div style={{ color: "var(--fp-secondary)", fontSize: "0.75rem" }}>
                      {product.productType || "No type"}
                    </div>
                  </td>
                  <td className="fp-tabular">
                    <div>{product.primaryPrice}</div>
                    <div style={{ color: "var(--fp-secondary)", fontSize: "0.75rem" }}>
                      {product.variantCount} variant(s)
                    </div>
                  </td>
                  <td style={{ maxWidth: 220 }}>
                    {product.seoTitle ? (
                      product.seoTitle
                    ) : (
                      <span style={{ color: "var(--fp-error)" }}>Missing</span>
                    )}
                  </td>
                  <td>
                    <div>{product.primaryBarcode || "No GTIN"}</div>
                    <div style={{ color: "var(--fp-secondary)", fontSize: "0.75rem" }}>
                      {product.primarySku || "No SKU"}
                    </div>
                  </td>
                  <td>
                    <StatusBadge tone={statusToTone(product.auditStatus)}>
                      {formatAuditStatusLabel(product.auditStatus)} ({product.overallScore}%)
                    </StatusBadge>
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
