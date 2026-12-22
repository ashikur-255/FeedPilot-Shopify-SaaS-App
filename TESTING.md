# Testing Guide

## Automated Test Suites

- **Unit Tests (`tests/unit/`):** GS1 GTIN check-digit math, all 10 SEO rules, Google Shopping feed rules, store health checks, weighted scoring, AES-256-GCM crypto, encrypted session storage, GraphQL backoff, bulk JSONL parsing, CSV/PDF reports, UI primitives, env validation, and webhook handlers.
- **Integration Tests (`tests/integration/`):** Webhook idempotency/GDPR dispatch and bulk fix preview/entitlement/GraphQL history flows.
- **E2E Tests (`tests/e2e/`):** Playwright public entry & `/health` checks (extend with authenticated Shopify dev store session for embedded flows).

## Commands

```bash
npm test
npm run test:e2e
npm run typecheck
npm run lint
npm run format:check
```
