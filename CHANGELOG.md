# Changelog

## 1.0.0 — FeedPilot Initial Release Architecture

- Initialized Shopify React Router (`2026-10`) embedded application with Polaris Web Components and App Bridge.
- Added 14-model multi-tenant PostgreSQL Prisma schema and AES-256-GCM encrypted session storage.
- Built Shopify GraphQL Admin API client with throttle/429 backoff, cursor sync, and bulk JSONL parser.
- Implemented SEO (10 rules), Google Shopping Feed (with GS1 GTIN check-digit validation), and Store Health audit engines.
- Built all 11 embedded application routes including Overview Dashboard, Products, Product Detail Safe Edit, SEO Audit, Feed Health, Issues & Bulk Fix, CSV/PDF Reports, Automation, Store Health, Settings, and Billing.
- Added idempotent HMAC-verified webhook and GDPR compliance processors plus 52 automated unit/integration tests.
