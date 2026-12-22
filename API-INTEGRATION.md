# Shopify API Integration

- **API:** Shopify GraphQL Admin API `2026-10` (no deprecated REST Admin API).
- **Scopes (`shopify.app.toml`):** `read_products,write_products,read_legal_policies,read_shipping`.
- **Rate Limits & Retries:** `executeShopifyGraphql` handles HTTP 429 (`Retry-After`), 5xx, and GraphQL `THROTTLED` errors with exponential backoff and cost-extension awareness.
- **Catalog Sync:** Cursor-paginated `PRODUCTS_SYNC_QUERY` + `bulkOperationRunQuery` JSONL support (`parseShopifyBulkProductsJsonl`).
- **Mutations:** `productUpdate` (`ProductUpdateInput`), `productVariantsBulkUpdate`, `appSubscriptionCreate` (test mode by default).
- **Webhooks:** `app/uninstalled`, `app/scopes_update`, `products/create`, `products/update`, `products/delete`, and mandatory GDPR topics (`customers/data_request`, `customers/redact`, `shop/redact`).
