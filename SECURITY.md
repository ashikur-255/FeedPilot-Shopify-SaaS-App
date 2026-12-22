# Security Architecture

- **Authentication:** Official `@shopify/shopify-app-react-router` OAuth & session token verification (`authenticate.admin(request)`).
- **Token Protection:** `EncryptedPrismaSessionStorage` encrypts Shopify `accessToken` and `refreshToken` using AES-256-GCM (`ENCRYPTION_KEY`) before storing in PostgreSQL.
- **Production Boot Guard:** `validateProductionEnv()` refuses to start in `NODE_ENV=production` without `SHOPIFY_API_KEY`, `SHOPIFY_API_SECRET`, `SHOPIFY_APP_URL`, `DATABASE_URL`, and `ENCRYPTION_KEY`.
- **Webhook Security:** All webhook routes verify Shopify HMAC via `authenticate.webhook(request)` and deduplicate using `WebhookEvent.webhookId`.
- **Tenant Isolation:** Every query and mutation filters explicitly by authenticated `shop.id`.
- **Validation & Output Safety:** Zod schemas validate inputs/env; CSV exports neutralize formula-injection prefixes (`=`, `+`, `-`, `@`).
- **GDPR Compliance:** No customer PII is persisted; `app/uninstalled` revokes sessions/subscriptions, and `shop/redact` cascades full tenant deletion.
