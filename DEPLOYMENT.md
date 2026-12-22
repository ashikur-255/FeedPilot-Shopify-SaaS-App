# Production Deployment Guide

## Requirements

1. Managed PostgreSQL 16+ database (`DATABASE_URL`).
2. Node.js 22+ HTTPS runtime (containerized via included `Dockerfile` or managed Node PaaS).
3. Required production environment variables:
   - `NODE_ENV=production`
   - `SHOPIFY_API_KEY`
   - `SHOPIFY_API_SECRET`
   - `SHOPIFY_APP_URL` (HTTPS origin)
   - `SCOPES=read_products,write_products,read_legal_policies,read_shipping`
   - `DATABASE_URL`
   - `ENCRYPTION_KEY` (64 hex chars)
   - `SHOPIFY_BILLING_LIVE=false` (set `"true"` only after App Store billing review)

## Deployment Sequence

1. Build: `npm ci && npm run build`
2. Run database migrations: `npx prisma migrate deploy`
3. Start server: `npm run start` (`react-router-serve ./build/server/index.js`)
4. Verify `/health` returns `200 OK` and deploy Shopify config/webhooks via `shopify app deploy`.
5. Configure automated daily PostgreSQL backups and error/log aggregation.
