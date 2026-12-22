# FeedPilot

**Optimize Your Product Data. Improve Your Store Health. Get Shopping-Ready.**

FeedPilot is a multi-tenant embedded Shopify application built with React Router v7, TypeScript, Prisma, PostgreSQL, Shopify GraphQL Admin API (`2026-10`), App Bridge, and Polaris Web Components.

## Core Modules

- **Overview Dashboard (`/app`):** Real store health, SEO health, feed readiness, issue distribution, health trend charts, top issues, recently audited products, and recent activity.
- **Product Management (`/app/products`):** Server-side pagination, search, status/audit filters, sorting, multi-select bulk editing, and catalog synchronization.
- **Product Detail & Safe Edit (`/app/products/:id`):** SEO & Shopping feed diagnostics, image/alt review, variant/identifier checks, and 7-step diff-previewed editing via Shopify GraphQL Admin API.
- **SEO Audit (`/app/audit`):** 10-rule catalog SEO engine including duplicate title/description detection.
- **Google Shopping Feed Audit (`/app/feed-health`):** Documented Google Merchant Center checks (including GS1 Modulo-10 GTIN check digits and conditional identifier logic).
- **Issues & Bulk Fix (`/app/issues`):** Cross-catalog issue explorer, diff preview, batch execution, partial-failure tracking, and retry for failed items.
- **Audit Reports (`/app/reports`):** Filterable CSV (formula-injection safe) and PDF exports.
- **Store Health (`/app/store-health`):** Verifiable domain, policies, delivery profiles, currency checks, and explicit non-auto-verifiable compliance markers.
- **Automation & Webhooks (`/app/automation`):** Idempotent HMAC-verified webhooks (`products/*`, `app/uninstalled`, `customers/data_request`, `customers/redact`, `shop/redact`).
- **Billing & Settings (`/app/billing`, `/app/settings`):** Free, Pro, and Business subscription tiers (Shopify `appSubscriptionCreate` in test mode by default) and store preferences.

> **Diagnostic Disclaimer:** FeedPilot provides transparent diagnostics based on documented Shopify and Google Merchant Center specifications. It does not guarantee Google Merchant Center approval or Shopping ad visibility.

See [DEVELOPMENT.md](DEVELOPMENT.md), [ARCHITECTURE.md](ARCHITECTURE.md), [DATABASE.md](DATABASE.md), [API-INTEGRATION.md](API-INTEGRATION.md), [SECURITY.md](SECURITY.md), [TESTING.md](TESTING.md), and [DEPLOYMENT.md](DEPLOYMENT.md).
