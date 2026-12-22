# Database Architecture

FeedPilot uses PostgreSQL via Prisma (`prisma/schema.prisma`). Initial PostgreSQL migration is located in `prisma/migrations/20261222000000_init_postgresql/migration.sql`.

## Multi-Tenant Models

- `Shop`: Tenant root keyed by `shopDomain` with store metadata, plan tier, and uninstall/redaction timestamps.
- `Session`: Official Shopify session storage with AES-256-GCM encrypted `accessToken` and `refreshToken` plus refresh expiry fields.
- `Product`, `ProductVariant`, `ProductImage`: Normalized Shopify catalog records scoped by `shopId` with soft-delete (`deletedAt`).
- `AuditRule`, `Audit`, `AuditIssue`, `AuditHistory`: Rule metadata, audit run metrics, open/resolved issue records, and immutable field change logs.
- `BulkOperation`: Tracks `SYNC_QUERY` and `BULK_FIX_MUTATION` runs, partial failures, and retry payloads.
- `WebhookEvent`: Idempotent delivery log keyed by unique `webhookId`.
- `Notification`, `Subscription`, `AppSetting`: Store alerts, billing state, and shop preferences.

All tenant-owned relations cascade on `Shop` deletion during GDPR `shop/redact`.
