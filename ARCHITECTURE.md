# FeedPilot Architecture

## Stack

- **Frontend / Routing:** React 18, React Router v7 (`@react-router/node`), TypeScript, Polaris Web Components (`@shopify/polaris-types`), Shopify App Bridge (`@shopify/app-bridge-react`), Recharts.
- **Backend:** React Router server loaders/actions, `@shopify/shopify-app-react-router`, Zod validation, `pdfkit`.
- **Database:** PostgreSQL + Prisma ORM with multi-tenant `shopId` isolation.

## Layer Separation

- `app/routes/` — Thin authenticated HTTP entrypoints (loaders/actions + UI).
- `app/services/auth/` — `requireShopContext` tenant session resolution.
- `app/services/shopify/` — GraphQL Admin API (`2026-10`) client with exponential backoff, queries, and mutations.
- `app/services/sync/` — Cursor-paginated incremental sync, `bulkOperationRunQuery` JSONL parser, and store snapshot sync.
- `app/services/audit/` — Pure SEO, Google Shopping Feed, GS1 GTIN, Store Health, and scoring engines + persistence runner.
- `app/services/bulk-fix/` — Single-product safe edit and multi-product diff preview/execution/retry.
- `app/services/reports/` — Aggregated DB queries, injection-safe CSV, and PDF export.
- `app/services/webhooks/` — HMAC-verified idempotent webhook processor & GDPR compliance workflows.
- `app/services/billing/` — Plan entitlements and `appSubscriptionCreate` integration.
- `app/repositories/` — Tenant-scoped Prisma persistence helpers.
