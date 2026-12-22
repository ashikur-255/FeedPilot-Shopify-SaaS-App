import { useEffect } from "react";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Form, Link, useActionData, useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { z } from "zod";
import prisma from "../db.server";
import { requireShopContext } from "../services/auth/tenant.server";
import { getShopPlanEntitlements } from "../services/billing/plans.server";

const settingsSchema = z.object({
  autoAuditOnWebhook: z.boolean(),
  emailNotifications: z.boolean(),
  criticalAlertsOnly: z.boolean(),
  defaultTargetCountry: z.string().trim().min(2).max(5),
  defaultCondition: z.enum(["new", "refurbished", "used"]),
  syncBatchSize: z.coerce.number().int().min(10).max(100),
});

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { shop } = await requireShopContext(request);
  const plan = await getShopPlanEntitlements(shop.id);

  return {
    shop: {
      shopDomain: shop.shopDomain,
      name: shop.name ?? shop.shopDomain,
      currencyCode: shop.currencyCode,
      lastSyncedAt: shop.lastSyncedAt?.toISOString() ?? null,
    },
    settings: shop.appSetting ?? {
      autoAuditOnWebhook: true,
      emailNotifications: false,
      criticalAlertsOnly: true,
      defaultTargetCountry: "US",
      defaultCondition: "new",
      syncBatchSize: 50,
    },
    plan,
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop } = await requireShopContext(request);
  const formData = await request.formData();

  const parsed = settingsSchema.safeParse({
    autoAuditOnWebhook: formData.get("autoAuditOnWebhook") === "on",
    emailNotifications: formData.get("emailNotifications") === "on",
    criticalAlertsOnly: formData.get("criticalAlertsOnly") === "on",
    defaultTargetCountry: String(formData.get("defaultTargetCountry") ?? "US").toUpperCase(),
    defaultCondition: String(formData.get("defaultCondition") ?? "new"),
    syncBatchSize: formData.get("syncBatchSize") ?? 50,
  });

  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message || "Invalid settings values." };
  }

  await prisma.appSetting.upsert({
    where: { shopId: shop.id },
    update: parsed.data,
    create: { shopId: shop.id, ...parsed.data },
  });

  return { ok: true, message: "Settings saved." };
};

export default function SettingsPage() {
  const { shop, settings, plan } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const shopify = useAppBridge();

  useEffect(() => {
    if (actionData?.message) {
      shopify.toast.show(actionData.message);
    }
  }, [actionData, shopify]);

  return (
    <s-page heading="Settings" inlineSize="large">
      <div className="fp-page-canvas">
        {actionData && !actionData.ok ? (
          <s-banner tone="critical" heading="Unable to save settings">
            {actionData.message}
          </s-banner>
        ) : null}

        <div className="fp-two-col-grid">
          <section className="fp-card">
            <div className="fp-card-header">
              <div>
                <h3 className="fp-card-title">Audit, Monitoring &amp; Sync Preferences</h3>
                <p className="fp-card-subtitle">
                  Configure how FeedPilot syncs and evaluates your catalog
                </p>
              </div>
            </div>

            <Form method="post" style={{ display: "grid", gap: 14 }}>
              <label
                style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.875rem" }}
              >
                <input
                  type="checkbox"
                  name="autoAuditOnWebhook"
                  defaultChecked={settings.autoAuditOnWebhook}
                />
                Automatically re-audit products when Shopify fires product create/update webhooks
              </label>

              <label
                style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.875rem" }}
              >
                <input
                  type="checkbox"
                  name="emailNotifications"
                  defaultChecked={settings.emailNotifications}
                />
                Enable summary diagnostic notifications
              </label>

              <label
                style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.875rem" }}
              >
                <input
                  type="checkbox"
                  name="criticalAlertsOnly"
                  defaultChecked={settings.criticalAlertsOnly}
                />
                Create alerts only when critical issues are detected
              </label>

              <div className="fp-form-grid-3">
                <label className="fp-field">
                  <span>Target Country (ISO)</span>
                  <input
                    className="fp-input"
                    type="text"
                    name="defaultTargetCountry"
                    defaultValue={settings.defaultTargetCountry}
                    maxLength={5}
                  />
                </label>

                <label className="fp-field">
                  <span>Default Condition</span>
                  <select
                    className="fp-select"
                    name="defaultCondition"
                    defaultValue={settings.defaultCondition}
                  >
                    <option value="new">new</option>
                    <option value="refurbished">refurbished</option>
                    <option value="used">used</option>
                  </select>
                </label>

                <label className="fp-field">
                  <span>Sync Batch Size (10-100)</span>
                  <input
                    className="fp-input"
                    type="number"
                    name="syncBatchSize"
                    min={10}
                    max={100}
                    defaultValue={settings.syncBatchSize}
                  />
                </label>
              </div>

              <div>
                <s-button type="submit" variant="primary">
                  Save Preferences
                </s-button>
              </div>
            </Form>
          </section>

          <aside style={{ display: "grid", gap: 16 }}>
            <section className="fp-card">
              <h3 className="fp-card-title" style={{ marginBottom: 12 }}>
                Store &amp; Plan Information
              </h3>
              <dl className="fp-kv-list">
                <div className="fp-kv-row">
                  <dt className="fp-kv-label">Store</dt>
                  <dd className="fp-kv-value">{shop.name}</dd>
                </div>
                <div className="fp-kv-row">
                  <dt className="fp-kv-label">Domain</dt>
                  <dd className="fp-kv-value">{shop.shopDomain}</dd>
                </div>
                <div className="fp-kv-row">
                  <dt className="fp-kv-label">Currency</dt>
                  <dd className="fp-kv-value">{shop.currencyCode}</dd>
                </div>
                <div className="fp-kv-row">
                  <dt className="fp-kv-label">Current Plan</dt>
                  <dd className="fp-kv-value">
                    {plan.name} (up to {plan.productLimit} products)
                  </dd>
                </div>
              </dl>
              <div style={{ marginTop: 14 }}>
                <Link className="fp-btn fp-btn-secondary" to="/app/billing">
                  Manage Subscription
                </Link>
              </div>
            </section>

            <section className="fp-card">
              <h3 className="fp-card-title" style={{ marginBottom: 8 }}>
                Privacy &amp; Support
              </h3>
              <p style={{ margin: "0 0 8px", fontSize: "0.8125rem", color: "var(--fp-secondary)" }}>
                FeedPilot stores zero customer personal data (PII) and honors mandatory Shopify GDPR
                webhooks (`customers/data_request`, `customers/redact`, `shop/redact`). Offline
                tokens are encrypted at rest using AES-256-GCM.
              </p>
              <p style={{ margin: 0, fontSize: "0.8125rem", color: "var(--fp-secondary)" }}>
                Diagnostics are guidance based on documented Shopify and Google Merchant Center
                rules and do not guarantee Merchant Center approval.
              </p>
            </section>
          </aside>
        </div>
      </div>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
