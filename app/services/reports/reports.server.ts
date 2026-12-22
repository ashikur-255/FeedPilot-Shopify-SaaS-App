import type { AuditDomain, IssueSeverity } from "@prisma/client";
import PDFDocument from "pdfkit";
import prisma from "../../db.server";

export type ReportType =
  | "OVERALL_HEALTH"
  | "PRODUCT_SEO"
  | "SHOPPING_FEED"
  | "MISSING_ATTRIBUTES"
  | "PRODUCT_ISSUES"
  | "AUDIT_HISTORY";

export interface ReportFilter {
  reportType: ReportType;
  severity?: IssueSeverity | "ALL";
  productId?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface ReportRow {
  productId?: string | null;
  productTitle: string;
  handle: string;
  domain: string;
  severity: string;
  ruleCode: string;
  field: string;
  currentValue: string;
  message: string;
  recommendation: string;
  detectedAt: string;
}

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

export function sanitizeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = FORMULA_PREFIX.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function generateCsvReport(rows: ReportRow[]): string {
  const headers = [
    "Product Title",
    "Handle",
    "Domain",
    "Severity",
    "Rule Code",
    "Field",
    "Current Value",
    "Issue",
    "Recommended Action",
    "Detected At",
  ];

  const lines = [headers.map(sanitizeCsvCell).join(",")];
  for (const row of rows) {
    lines.push(
      [
        row.productTitle,
        row.handle,
        row.domain,
        row.severity,
        row.ruleCode,
        row.field,
        row.currentValue,
        row.message,
        row.recommendation,
        row.detectedAt,
      ]
        .map(sanitizeCsvCell)
        .join(","),
    );
  }

  return lines.join("\r\n");
}

export async function getReportDataset(shopId: string, filter: ReportFilter) {
  const shop = await prisma.shop.findUnique({ where: { id: shopId } });
  const latestAudit = await prisma.audit.findFirst({
    where: { shopId, status: "COMPLETED" },
    orderBy: { completedAt: "desc" },
  });

  const dateFilter: { gte?: Date; lte?: Date } = {};
  if (filter.dateFrom) dateFilter.gte = new Date(filter.dateFrom);
  if (filter.dateTo) {
    const end = new Date(filter.dateTo);
    end.setHours(23, 59, 59, 999);
    dateFilter.lte = end;
  }

  let domainFilter: AuditDomain | undefined;
  if (filter.reportType === "PRODUCT_SEO") domainFilter = "SEO";
  else if (filter.reportType === "SHOPPING_FEED") domainFilter = "SHOPPING_FEED";

  const issues = await prisma.auditIssue.findMany({
    where: {
      shopId,
      status: "OPEN",
      ...(domainFilter ? { domain: domainFilter } : {}),
      ...(filter.severity && filter.severity !== "ALL" ? { severity: filter.severity } : {}),
      ...(filter.productId ? { productId: filter.productId } : {}),
      ...(filter.reportType === "MISSING_ATTRIBUTES"
        ? {
            ruleCode: {
              in: [
                "SEO_MISSING_TITLE",
                "SEO_MISSING_DESCRIPTION",
                "SEO_MISSING_PRODUCT_TYPE",
                "FEED_MISSING_BRAND",
                "FEED_MISSING_IDENTIFIER_PAIR",
                "FEED_MISSING_CATEGORY",
                "FEED_MISSING_IMAGE_LINK",
              ],
            },
          }
        : {}),
      ...(Object.keys(dateFilter).length > 0 ? { detectedAt: dateFilter } : {}),
    },
    include: {
      product: { select: { title: true, handle: true } },
    },
    orderBy: [{ severity: "asc" }, { detectedAt: "desc" }],
    take: 1000,
  });

  const historicalAudits = await prisma.audit.findMany({
    where: {
      shopId,
      ...(Object.keys(dateFilter).length > 0 ? { startedAt: dateFilter } : {}),
    },
    orderBy: { startedAt: "desc" },
    take: 50,
  });

  const rows: ReportRow[] = issues.map((issue) => ({
    productId: issue.productId,
    productTitle: issue.product?.title ?? "Store-Level",
    handle: issue.product?.handle ?? "",
    domain: issue.domain,
    severity: issue.severity,
    ruleCode: issue.ruleCode,
    field: issue.field,
    currentValue: issue.currentValue ?? "",
    message: issue.message,
    recommendation: issue.recommendation,
    detectedAt: issue.detectedAt.toISOString(),
  }));

  return {
    shopDomain: shop?.shopDomain ?? "",
    latestAudit,
    historicalAudits,
    rows,
  };
}

export async function generatePdfReportBuffer(options: {
  title: string;
  shopDomain: string;
  summary: {
    overallScore: number;
    seoScore: number;
    feedScore: number;
    criticalCount: number;
    warningCount: number;
    auditedProducts: number;
  };
  rows: ReportRow[];
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: "A4" });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.fillColor("#1B2A4A").fontSize(20).text("FeedPilot Diagnostic Report");
    doc.moveDown(0.3);
    doc
      .fillColor("#64748B")
      .fontSize(10)
      .text(
        `Store: ${options.shopDomain}   |   Report: ${options.title}   |   Generated: ${new Date().toISOString()}`,
      );

    doc.moveDown(1);
    doc.fillColor("#1B2A4A").fontSize(13).text("Executive Summary");
    doc.moveDown(0.3);
    doc
      .fillColor("#334155")
      .fontSize(10)
      .text(
        `Overall Health: ${options.summary.overallScore}/100   |   SEO Score: ${options.summary.seoScore}/100   |   Feed Readiness: ${options.summary.feedScore}/100`,
      );
    doc.text(
      `Audited Products: ${options.summary.auditedProducts}   |   Critical Issues: ${options.summary.criticalCount}   |   Warnings: ${options.summary.warningCount}`,
    );

    doc.moveDown(0.6);
    doc
      .fillColor("#64748B")
      .fontSize(8)
      .text(
        "Note: FeedPilot provides transparent diagnostics based on documented Shopify and Google Merchant Center specifications. It does not guarantee Google Merchant Center approval.",
      );

    doc.moveDown(1);
    doc.fillColor("#1B2A4A").fontSize(13).text(`Detected Issues (${options.rows.length})`);
    doc.moveDown(0.4);

    if (options.rows.length === 0) {
      doc.fillColor("#16A36A").fontSize(10).text("No open issues matched your selected filters.");
    } else {
      for (const row of options.rows.slice(0, 120)) {
        doc
          .fillColor(row.severity === "CRITICAL" ? "#DC5252" : "#1B2A4A")
          .fontSize(10)
          .text(`[${row.severity}] ${row.productTitle} — ${row.ruleCode}`);
        doc.fillColor("#475569").fontSize(9).text(`Issue: ${row.message}`);
        doc.fillColor("#64748B").fontSize(9).text(`Action: ${row.recommendation}`);
        doc.moveDown(0.45);
      }
    }

    doc.end();
  });
}
