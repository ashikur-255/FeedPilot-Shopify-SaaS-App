# Development Guide

## Prerequisites

- Node.js `>=22.20.0` (verified on `v22.23.4`)
- PostgreSQL 16+ (PostgreSQL 19 installed locally)
- Shopify Partner account and Development Store (`*.myshopify.com`)

## Local Setup

1. Copy `.env.example` to `.env` and set:
   - `DATABASE_URL` (PostgreSQL connection string)
   - `ENCRYPTION_KEY` (64-hex-character key generated via `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
   - `SHOPIFY_API_KEY`, `SHOPIFY_API_SECRET`, `SHOPIFY_APP_URL` (or link via Shopify CLI)
2. Apply PostgreSQL migrations and generate Prisma Client:
   ```bash
   npx prisma generate
   npx prisma migrate deploy
   ```
3. Link and run with Shopify CLI (starts Cloudflare tunnel and OAuth):
   ```bash
   npx @shopify/cli@latest app config link
   npx @shopify/cli@latest app dev
   ```

## Scripts

- `npm run typecheck` — React Router typegen + TypeScript strict check
- `npm run lint` — ESLint check
- `npm run format:check` — Prettier check
- `npm test` — Run Vitest unit and integration suites
- `npm run test:e2e` — Run Playwright E2E specs
- `npm run build` — Build production client + SSR bundles
