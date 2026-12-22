import { useEffect } from "react";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import prisma from "../db.server";
import {
  DataTableShell,
  formatAuditStatusLabel,
  KpiCard,
  StatusBadge,
  statusToTone,
} from "../components/ui";
import { requireShopContext } from "../services/auth/tenant.server";
import { getShopPlanEntitlements } from "../services/billing/plans.server";
import { retryWebhookEvent } from "../services/webhooks/processor.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { shop } = await requireShopContext(request);

  const [events, bulkOps, notifications, entitlements] = await Promise.all([
    prisma.webhookEvent.findMany({
      where: { shopDomain: shop.shopDomain },
      orderBy: { receivedAt: "desc" },
      take: 30,
    }),
    prisma.bulkOperation.findMany({
      where: { shopId: shop.id },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
    prisma.notification.findMany({
      where: { shopId: shop.id },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
    getShopPlanEntitlements(shop.id),
  ]);

  return {
    autoAuditOnWebhook: shop.appSetting?.autoAuditOnWebhook ?? true,
    allowAutoMonitoring: entitlements.allowAutoMonitoring,
    events: events.map((e) => ({
      ...e,
      receivedAt: e.receivedAt.toISOString(),
      processedAt: e.processedAt?.toISOString() ?? null,
    })),
    bulkOps: bulkOps.map((b) => ({
      ...b,
      createdAt: b.createdAt.toISOString(),
      completedAt: b.completedAt?.toISOString() ?? null,
    })),
    notifications: notifications.map((n) => ({
      ...n,
      createdAt: n.createdAt.toISOString(),
      readAt: n.readAt?.toISOString() ?? null,
    })),
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop } = await requireShopContext(request);
  const formData = await request.formData();
  const intent = String(formData.get("intent") ?? "");

  try {
    if (intent === "retry_webhook") {
      const eventId = String(formData.get("eventId") ?? "");
      await retryWebhookEvent(shop.id, eventId);
      return { ok: true, message: "Webhook event reprocessed successfully." };
    }

    if (intent === "mark_notifications_read") {
      await prisma.notification.updateMany({
        where: { shopId: shop.id, readAt: null },
        data: { readAt: new Date() },
      });
      return { ok: true, message: "All notifications marked as read." };
    }

    return { ok: false, message: "Unknown action." };
  } catch (error) {
    if (error instanceof Response) throw error;
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Automation action failed.",
    };
  }
};

export default function AutomationPage() {
  const { autoAuditOnWebhook, allowAutoMonitoring, events, bulkOps, notifications } =
    useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const shopify = useAppBridge();

  useEffect(() => {
    if (fetcher.data?.message) {
      shopify.toast.show(fetcher.data.message);
    }
  }, [fetcher.data, shopify]);

  const failedWebhooks = events.filter((e) => e.status === "FAILED").length;
  const unreadNotifications = notifications.filter((n) => !n.readAt).length;

  return (
    <s-page heading="Automation & Webhook Monitoring" inlineSize="large">
      <s-button
        slot="primary-action"
        variant="secondary"
        disabled={unreadNotifications === 0}
        onClick={() => fetcher.submit({ intent: "mark_notifications_read" }, { method: "POST" })}
      >
        Mark Alerts Read ({unreadNotifications})
      </s-button>

      <div className="fp-page-canvas">
        <div className="fp-kpi-grid">
          <KpiCard
            label="Webhook Auto Re-Audit"
            value={autoAuditOnWebhook ? "Enabled" : "Paused"}
            badgeTone={allowAutoMonitoring ? "passed" : "info"}
            badgeLabel={allowAutoMonitoring ? "Pro/Business" : "Configurable"}
          />
          <KpiCard
            label="Recorded Webhook Events"
            value={events.length}
            helperText="HMAC-verified & idempotent"
          />
          <KpiCard
            label="Failed Webhooks"
            value={failedWebhooks}
            badgeTone={failedWebhooks > 0 ? "critical" : "passed"}
            badgeLabel={failedWebhooks > 0 ? "Retry available" : "Healthy"}
          />
          <KpiCard
            label="Sync / Bulk Jobs"
            value={bulkOps.length}
            helperText="Catalog sync & bulk fix tracking"
          />
        </div>

        <DataTableShell
          toolbar={
            <div>
              <h3 className="fp-card-title">Recent Shopify Webhooks</h3>
              <p className="fp-card-subtitle">
                Tracks products/create, products/update, products/delete, app/uninstalled, and GDPR
                compliance topics
              </p>
            </div>
          }
          isEmpty={events.length === 0}
          emptyTitle="No webhook deliveries logged yet"
          emptyDescription="Shopify webhook events appear here automatically once received and HMAC-verified."
        >
          <table className="fp-data-table">
            <thead>
              <tr>
                <th>Topic</th>
                <th>Status</th>
                <th>Attempts</th>
                <th>Received</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {events.map((ev) => (
                <tr key={ev.id}>
                  <td style={{ fontWeight: 600 }}>{ev.topic}</td>
                  <td>
                    <StatusBadge tone={statusToTone(ev.status)}>
                      {formatAuditStatusLabel(ev.status)}
                    </StatusBadge>
                  </td>
                  <td className="fp-tabular">{ev.attempts}</td>
                  <td>{new Date(ev.receivedAt).toLocaleString()}</td>
                  <td>
                    {ev.status === "FAILED" ? (
                      <button
                        type="button"
                        className="fp-btn fp-btn-secondary"
                        style={{ width: "auto" }}
                        onClick={() =>
                          fetcher.submit(
                            { intent: "retry_webhook", eventId: ev.id },
                            { method: "POST" },
                          )
                        }
                      >
                        Retry
                      </button>
                    ) : (
                      ev.errorMessage || "—"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      </div>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
