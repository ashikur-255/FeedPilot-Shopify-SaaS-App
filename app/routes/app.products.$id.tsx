import { useEffect, useState } from "react";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData, useNavigate } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import prisma from "../db.server";
import {
  DataTableShell,
  EmptyState,
  KpiCard,
  StatusBadge,
  formatActorLabel,
  formatAuditStatusLabel,
  formatDomainLabel,
  formatSeverityLabel,
  statusToTone,
} from "../components/ui";
import { requireShopContext } from "../services/auth/tenant.server";
import { applySingleProductEdit } from "../services/bulk-fix/bulk-fix.server";

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  const { shop } = await requireShopContext(request);
  const productId = params.id;

  const product = await prisma.product.findFirst({
    where: { id: productId, shopId: shop.id, deletedAt: null },
    include: {
      variants: { orderBy: { position: "asc" } },
      images: { orderBy: { position: "asc" } },
      auditIssues: {
        where: { status: "OPEN" },
        orderBy: [{ severity: "asc" }, { detectedAt: "desc" }],
      },
      auditHistory: {
        orderBy: { createdAt: "desc" },
        take: 25,
      },
    },
  });

  if (!product) {
    throw new Response("Product not found", { status: 404 });
  }

  return {
    product: {
      ...product,
      variants: product.variants.map((v) => ({
        ...v,
        price: Number(v.price),
        compareAtPrice: v.compareAtPrice ? Number(v.compareAtPrice) : null,
      })),
      auditIssues: product.auditIssues.map((i) => ({
        ...i,
        detectedAt: i.detectedAt.toISOString(),
      })),
      auditHistory: product.auditHistory.map((h) => ({
        ...h,
        createdAt: h.createdAt.toISOString(),
      })),
    },
  };
};

export const action = async ({ request, params }: ActionFunctionArgs) => {
  const { admin, shop } = await requireShopContext(request);
  const formData = await request.formData();

  if (formData.get("confirmed") !== "true") {
    return {
      ok: false,
      message: "Please review and confirm your changes before saving to Shopify.",
    };
  }

  try {
    const result = await applySingleProductEdit(
      shop.id,
      {
        productId: String(params.id),
        title: String(formData.get("title") ?? ""),
        handle: String(formData.get("handle") ?? ""),
        vendor: String(formData.get("vendor") ?? ""),
        productType: String(formData.get("productType") ?? ""),
        seoTitle: String(formData.get("seoTitle") ?? ""),
        seoDescription: String(formData.get("seoDescription") ?? ""),
        variantId: String(formData.get("variantId") ?? "") || undefined,
        barcode: String(formData.get("barcode") ?? ""),
        sku: String(formData.get("sku") ?? ""),
      },
      admin,
      "MERCHANT",
    );

    if (!result.updated) {
      return { ok: true, message: "No field changes detected.", diffs: [] };
    }

    return {
      ok: true,
      message: `Saved ${result.diffs.length} field update(s) to Shopify and re-audited product.`,
      diffs: result.diffs,
    };
  } catch (error) {
    if (error instanceof Response) throw error;
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Failed to save product updates.",
    };
  }
};

export default function ProductDetailAuditPage() {
  const { product } = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const navigate = useNavigate();
  const shopify = useAppBridge();

  const firstVariant = product.variants[0];

  const [title, setTitle] = useState(product.title);
  const [handle, setHandle] = useState(product.handle);
  const [vendor, setVendor] = useState(product.vendor);
  const [productType, setProductType] = useState(product.productType);
  const [seoTitle, setSeoTitle] = useState(product.seoTitle);
  const [seoDescription, setSeoDescription] = useState(product.seoDescription);
  const [barcode, setBarcode] = useState(firstVariant?.barcode ?? "");
  const [sku, setSku] = useState(firstVariant?.sku ?? "");
  const [reviewOpen, setReviewOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  const isSaving = fetcher.state !== "idle";

  useEffect(() => {
    if (fetcher.data?.message) {
      shopify.toast.show(fetcher.data.message);
    }
  }, [fetcher.data, shopify]);

  const proposedDiffs = [
    { label: "Title", current: product.title, proposed: title },
    { label: "URL Handle", current: product.handle, proposed: handle },
    { label: "Vendor / Brand", current: product.vendor, proposed: vendor },
    { label: "Product Type", current: product.productType, proposed: productType },
    { label: "SEO Title", current: product.seoTitle, proposed: seoTitle },
    { label: "SEO Description", current: product.seoDescription, proposed: seoDescription },
    ...(firstVariant
      ? [
          { label: "Barcode (GTIN)", current: firstVariant.barcode, proposed: barcode },
          { label: "SKU (MPN)", current: firstVariant.sku, proposed: sku },
        ]
      : []),
  ].filter((row) => row.current !== row.proposed);

  const submitConfirmedUpdate = () => {
    const fd = new FormData();
    fd.set("confirmed", confirmed ? "true" : "false");
    fd.set("title", title);
    fd.set("handle", handle);
    fd.set("vendor", vendor);
    fd.set("productType", productType);
    fd.set("seoTitle", seoTitle);
    fd.set("seoDescription", seoDescription);
    if (firstVariant) {
      fd.set("variantId", firstVariant.id);
      fd.set("barcode", barcode);
      fd.set("sku", sku);
    }
    fetcher.submit(fd, { method: "POST" });
    setReviewOpen(false);
    setConfirmed(false);
  };

  return (
    <s-page heading={product.title} inlineSize="large">
      <s-button
        slot="secondary-actions"
        variant="tertiary"
        onClick={() => navigate("/app/products")}
      >
        Back to Products
      </s-button>

      <div className="fp-page-canvas">
        {fetcher.data ? (
          <s-banner
            tone={fetcher.data.ok ? "success" : "critical"}
            heading={fetcher.data.ok ? "Update result" : "Update error"}
          >
            {fetcher.data.message}
          </s-banner>
        ) : null}

        <div className="fp-kpi-grid">
          <KpiCard
            label="Overall Score"
            value={`${product.overallScore}%`}
            badgeLabel={formatAuditStatusLabel(product.auditStatus)}
            badgeTone={statusToTone(product.auditStatus)}
          />
          <KpiCard
            label="SEO Score"
            value={`${product.seoScore}%`}
            helperText="Meta, handle, copy & alt text"
          />
          <KpiCard
            label="Shopping Feed Score"
            value={`${product.feedScore}%`}
            helperText="Google Merchant Center rules"
          />
          <KpiCard
            label="Open Issues"
            value={product.auditIssues.length}
            helperText={`${product.variants.length} variant(s) · ${product.images.length} image(s)`}
          />
        </div>

        <div className="fp-two-col-grid">
          <div style={{ display: "grid", gap: 16 }}>
            <DataTableShell
              toolbar={
                <div>
                  <h3 className="fp-card-title">Detected SEO &amp; Shopping Feed Issues</h3>
                  <p className="fp-card-subtitle">
                    Transparent diagnostics with rule-based recommendations
                  </p>
                </div>
              }
              isEmpty={product.auditIssues.length === 0}
              emptyTitle="No open issues"
              emptyDescription="This product passed all evaluated SEO and Shopping feed checks."
            >
              <table className="fp-data-table">
                <thead>
                  <tr>
                    <th>Issue</th>
                    <th>Domain</th>
                    <th>Severity</th>
                    <th>Recommendation</th>
                  </tr>
                </thead>
                <tbody>
                  {product.auditIssues.map((issue) => (
                    <tr key={issue.id}>
                      <td>{issue.message}</td>
                      <td>{formatDomainLabel(issue.domain)}</td>
                      <td>
                        <StatusBadge tone={statusToTone(issue.severity)}>
                          {formatSeverityLabel(issue.severity)}
                        </StatusBadge>
                      </td>
                      <td>{issue.recommendation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataTableShell>

            <section className="fp-card">
              <div className="fp-card-header">
                <div>
                  <h3 className="fp-card-title">Safe Product Editor (GraphQL Admin API)</h3>
                  <p className="fp-card-subtitle">
                    Modify supported fields, review current vs proposed values, and confirm before
                    saving
                  </p>
                </div>
              </div>

              <div style={{ display: "grid", gap: 12 }}>
                <label className="fp-field">
                  <span>Product Title</span>
                  <input
                    className="fp-input"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>

                <div className="fp-form-grid-2">
                  <label className="fp-field">
                    <span>URL Handle</span>
                    <input
                      className="fp-input"
                      value={handle}
                      onChange={(e) => setHandle(e.target.value)}
                    />
                  </label>
                  <label className="fp-field">
                    <span>Brand / Vendor</span>
                    <input
                      className="fp-input"
                      value={vendor}
                      onChange={(e) => setVendor(e.target.value)}
                    />
                  </label>
                </div>

                <label className="fp-field">
                  <span>Product Type</span>
                  <input
                    className="fp-input"
                    value={productType}
                    onChange={(e) => setProductType(e.target.value)}
                  />
                </label>

                <label className="fp-field">
                  <span>SEO Meta Title ({seoTitle.length} chars)</span>
                  <input
                    className="fp-input"
                    value={seoTitle}
                    onChange={(e) => setSeoTitle(e.target.value)}
                  />
                </label>

                <label className="fp-field">
                  <span>SEO Meta Description ({seoDescription.length} chars)</span>
                  <textarea
                    className="fp-textarea"
                    rows={3}
                    value={seoDescription}
                    onChange={(e) => setSeoDescription(e.target.value)}
                  />
                </label>

                {firstVariant ? (
                  <div className="fp-form-grid-2">
                    <label className="fp-field">
                      <span>Primary Variant Barcode (GTIN)</span>
                      <input
                        className="fp-input"
                        value={barcode}
                        onChange={(e) => setBarcode(e.target.value)}
                      />
                    </label>
                    <label className="fp-field">
                      <span>Primary Variant SKU (MPN)</span>
                      <input
                        className="fp-input"
                        value={sku}
                        onChange={(e) => setSku(e.target.value)}
                      />
                    </label>
                  </div>
                ) : null}

                <div>
                  <s-button
                    variant="primary"
                    disabled={proposedDiffs.length === 0}
                    onClick={() => {
                      setConfirmed(false);
                      setReviewOpen(true);
                    }}
                  >
                    Review Proposed Changes ({proposedDiffs.length})
                  </s-button>
                </div>

                {reviewOpen && proposedDiffs.length > 0 ? (
                  <div
                    style={{
                      border: "1px solid var(--fp-primary)",
                      borderRadius: 8,
                      padding: 14,
                      background: "var(--fp-primary-soft)",
                    }}
                  >
                    <h4 style={{ margin: "0 0 8px", fontSize: "0.875rem" }}>
                      Confirm Changes Before Saving to Shopify
                    </h4>
                    <div style={{ display: "grid", gap: 6, marginBottom: 12 }}>
                      {proposedDiffs.map((diff) => (
                        <div key={diff.label} style={{ fontSize: "0.8125rem" }}>
                          <strong>{diff.label}:</strong>{" "}
                          <span style={{ color: "var(--fp-secondary)" }}>
                            &ldquo;{diff.current || "empty"}&rdquo;
                          </span>
                          {" -> "}
                          <span style={{ fontWeight: 600 }}>
                            &ldquo;{diff.proposed || "empty"}&rdquo;
                          </span>
                        </div>
                      ))}
                    </div>
                    <label
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        fontSize: "0.8125rem",
                        marginBottom: 10,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={confirmed}
                        onChange={(e) => setConfirmed(e.target.checked)}
                      />
                      I confirm updating these values in Shopify Admin.
                    </label>
                    <div style={{ display: "flex", gap: 8 }}>
                      <s-button
                        variant="primary"
                        disabled={!confirmed || isSaving}
                        onClick={submitConfirmedUpdate}
                        {...(isSaving ? { loading: true } : {})}
                      >
                        Confirm &amp; Save to Shopify
                      </s-button>
                      <s-button variant="tertiary" onClick={() => setReviewOpen(false)}>
                        Cancel
                      </s-button>
                    </div>
                  </div>
                ) : null}
              </div>
            </section>
          </div>

          <aside style={{ display: "grid", gap: 16 }}>
            <section className="fp-card">
              <h3 className="fp-card-title" style={{ marginBottom: 12 }}>
                Images &amp; Alt Text ({product.images.length})
              </h3>
              {product.images.length === 0 ? (
                <EmptyState
                  title="No images"
                  description="Add at least one HTTPS product image in Shopify Admin."
                />
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {product.images.map((img) => (
                    <div
                      key={img.id}
                      style={{
                        display: "flex",
                        gap: 10,
                        alignItems: "center",
                        fontSize: "0.8125rem",
                      }}
                    >
                      <img
                        src={img.url}
                        alt={img.altText || product.title}
                        width={48}
                        height={48}
                        style={{
                          borderRadius: 6,
                          objectFit: "cover",
                          border: "1px solid var(--fp-border)",
                        }}
                      />
                      <div>
                        <div>
                          {img.altText || (
                            <span style={{ color: "var(--fp-warning)" }}>Missing alt text</span>
                          )}
                        </div>
                        <div style={{ color: "var(--fp-secondary)", fontSize: "0.75rem" }}>
                          {img.width && img.height
                            ? `${img.width}x${img.height}px`
                            : "Dimensions unavailable"}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="fp-card">
              <h3 className="fp-card-title" style={{ marginBottom: 12 }}>
                Variants &amp; Availability ({product.variants.length})
              </h3>
              <div style={{ display: "grid", gap: 8, fontSize: "0.8125rem" }}>
                {product.variants.map((v) => (
                  <div
                    key={v.id}
                    style={{ borderBottom: "1px solid var(--fp-border)", paddingBottom: 8 }}
                  >
                    <div style={{ fontWeight: 600 }}>{v.title}</div>
                    <div>
                      Price: {v.price} {v.currencyCode} · Stock: {v.inventoryQuantity} (
                      {v.availableForSale ? "in_stock" : "out_of_stock"})
                    </div>
                    <div style={{ color: "var(--fp-secondary)" }}>
                      GTIN: {v.barcode || "—"} · SKU: {v.sku || "—"}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="fp-card">
              <h3 className="fp-card-title" style={{ marginBottom: 12 }}>
                Audit History
              </h3>
              {product.auditHistory.length === 0 ? (
                <p style={{ margin: 0, fontSize: "0.8125rem", color: "var(--fp-secondary)" }}>
                  No edits recorded yet.
                </p>
              ) : (
                <div style={{ display: "grid", gap: 8, fontSize: "0.8125rem" }}>
                  {product.auditHistory.map((h) => (
                    <div
                      key={h.id}
                      style={{ borderBottom: "1px solid var(--fp-border)", paddingBottom: 6 }}
                    >
                      <strong>{h.field}</strong>: &ldquo;{h.previousValue || "empty"}&rdquo; →
                      &ldquo;
                      {h.newValue || "empty"}&rdquo;
                      <div style={{ color: "var(--fp-secondary)", fontSize: "0.75rem" }}>
                        {formatActorLabel(h.actorType)} · {new Date(h.createdAt).toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </aside>
        </div>
      </div>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
