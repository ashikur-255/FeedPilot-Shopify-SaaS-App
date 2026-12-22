import type { LoaderFunctionArgs } from "react-router";
import { requireShopContext } from "../services/auth/tenant.server";
import { getShopPlanEntitlements } from "../services/billing/plans.server";
import {
  generateCsvReport,
  generatePdfReportBuffer,
  getReportDataset,
  type ReportType,
} from "../services/reports/reports.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { shop } = await requireShopContext(request);
  const url = new URL(request.url);

  const format = url.searchParams.get("format") === "pdf" ? "pdf" : "csv";
  const reportType = (url.searchParams.get("reportType") || "OVERALL_HEALTH") as ReportType;
  const severity = (url.searchParams.get("severity") || "ALL") as never;
  const productId = url.searchParams.get("productId") || undefined;
  const dateFrom = url.searchParams.get("dateFrom") || undefined;
  const dateTo = url.searchParams.get("dateTo") || undefined;

  const dataset = await getReportDataset(shop.id, {
    reportType,
    severity,
    productId,
    dateFrom,
    dateTo,
  });

  const dateStamp = new Date().toISOString().slice(0, 10);

  if (format === "pdf") {
    const entitlements = await getShopPlanEntitlements(shop.id);
    if (!entitlements.allowPdfExport) {
      return new Response("PDF report export requires a Pro or Business plan.", { status: 403 });
    }

    const buffer = await generatePdfReportBuffer({
      title: reportType.replace(/_/g, " "),
      shopDomain: dataset.shopDomain,
      summary: {
        overallScore: dataset.latestAudit?.overallScore ?? 0,
        seoScore: dataset.latestAudit?.seoScore ?? 0,
        feedScore: dataset.latestAudit?.feedScore ?? 0,
        criticalCount: dataset.latestAudit?.criticalCount ?? 0,
        warningCount: dataset.latestAudit?.warningCount ?? 0,
        auditedProducts: dataset.latestAudit?.auditedProducts ?? 0,
      },
      rows: dataset.rows,
    });

    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="feedpilot-${reportType.toLowerCase()}-${dateStamp}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const csv = generateCsvReport(dataset.rows);
  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="feedpilot-${reportType.toLowerCase()}-${dateStamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
};
