import type { FormEvent } from "react";
import { useState } from "react";
import type { LoaderFunctionArgs } from "react-router";
import { redirect, useLoaderData } from "react-router";
import { APP_CONFIG } from "../../config/app.config";
import { login } from "../../shopify.server";
import styles from "./styles.module.css";

export function normalizeShopInput(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");
  if (!cleaned) return "";
  return cleaned.includes(".") ? cleaned : `${cleaned}.myshopify.com`;
}

export function shouldRedirectToEmbeddedApp(request: Request): boolean {
  const url = new URL(request.url);
  if (
    url.searchParams.get("shop") ||
    url.searchParams.get("host") ||
    url.searchParams.get("id_token") ||
    url.searchParams.get("embedded") === "1"
  ) {
    return true;
  }

  const secFetchDest = request.headers.get("sec-fetch-dest");
  const referer = request.headers.get("referer") ?? "";
  if (
    secFetchDest === "iframe" &&
    (referer.includes("admin.shopify.com") || referer.includes(".myshopify.com"))
  ) {
    return true;
  }

  return false;
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  if (shouldRedirectToEmbeddedApp(request)) {
    const url = new URL(request.url);
    const qs = url.searchParams.toString();
    throw redirect(qs ? `/app?${qs}` : "/app");
  }

  return { showForm: Boolean(login) };
};

export default function Index() {
  const { showForm } = useLoaderData<typeof loader>();
  const [shopValue, setShopValue] = useState("");

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    const normalized = normalizeShopInput(shopValue);
    if (!normalized) {
      event.preventDefault();
      return;
    }
    const input = event.currentTarget.elements.namedItem("shop") as HTMLInputElement | null;
    if (input) {
      input.value = normalized;
    }
    setShopValue(normalized);
  };

  return (
    <main className={styles.page}>
      <div className={styles.container}>
        <section className={styles.heroCard}>
          <div className={styles.brandRow}>
            <span className={styles.brandMark} aria-hidden="true">
              FP
            </span>
            <span className={styles.brandName}>{APP_CONFIG.name}</span>
            <span className={styles.apiPill}>Shopify Admin API {APP_CONFIG.apiVersion}</span>
          </div>

          <h1 className={styles.heading}>{APP_CONFIG.tagline}</h1>
          <p className={styles.subtitle}>
            Audit Shopify product SEO metadata, validate Google Merchant Center feed attributes, and
            apply verified catalog fixes safely inside Shopify Admin.
          </p>

          {showForm ? (
            <form
              className={styles.form}
              method="post"
              action="/auth/login"
              target="_top"
              onSubmit={handleSubmit}
            >
              <div className={styles.fieldGroup}>
                <label className={styles.label} htmlFor="shop-domain-input">
                  Shopify store domain
                </label>
                <div className={styles.inputRow}>
                  <input
                    id="shop-domain-input"
                    className={styles.input}
                    type="text"
                    name="shop"
                    value={shopValue}
                    onChange={(e) => setShopValue(e.target.value)}
                    placeholder="your-store.myshopify.com"
                    autoComplete="on"
                    required
                  />
                  <button className={styles.button} type="submit">
                    Open App
                  </button>
                </div>
                <span className={styles.helper}>Example: my-brand-store.myshopify.com</span>
              </div>
            </form>
          ) : null}
        </section>

        <section className={styles.featureGrid} aria-label="Core capabilities">
          <article className={styles.featureCard}>
            <h2 className={styles.featureTitle}>Catalog SEO Diagnostics</h2>
            <p className={styles.featureText}>
              Detect missing SEO titles, meta descriptions, empty handles, duplicate catalog copy,
              and missing image alt text across every product.
            </p>
          </article>
          <article className={styles.featureCard}>
            <h2 className={styles.featureTitle}>Google Shopping Readiness</h2>
            <p className={styles.featureText}>
              Validate GS1 GTIN check digits, conditional MPN/brand requirements, pricing,
              availability, and image attributes against official specifications.
            </p>
          </article>
          <article className={styles.featureCard}>
            <h2 className={styles.featureTitle}>Safe Bulk Optimization</h2>
            <p className={styles.featureText}>
              Inspect current versus proposed values before applying changes via Shopify GraphQL,
              with per-item results and full audit history.
            </p>
          </article>
        </section>

        <p className={styles.disclaimer}>
          Diagnostics are based on documented Shopify and Google Merchant Center specifications.
          FeedPilot does not guarantee Google Merchant Center approval or ad impressions.
        </p>
      </div>
    </main>
  );
}
