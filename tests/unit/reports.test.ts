import { describe, expect, it } from "vitest";
import {
  generateCsvReport,
  generatePdfReportBuffer,
  sanitizeCsvCell,
} from "../../app/services/reports/reports.server";

describe("Reports CSV and PDF generation", () => {
  it("neutralizes spreadsheet formula injection and escapes quotes cleanly in CSV", () => {
    expect(sanitizeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(sanitizeCsvCell("+SUM(A1:A2)")).toBe('"\'+SUM(A1:A2)"');

    const csv = generateCsvReport([
      {
        productTitle: 'Running Shoe "Pro"',
        handle: "running-shoe-pro",
        domain: "SEO",
        severity: "CRITICAL",
        ruleCode: "SEO_MISSING_TITLE",
        field: "seoTitle",
        currentValue: "",
        message: "Missing SEO title",
        recommendation: "Add SEO title",
        detectedAt: "2026-12-22T00:00:00.000Z",
      },
    ]);

    expect(csv).toContain("Product Title");
    expect(csv).toContain('"Running Shoe ""Pro"""');
  });

  it("generates a valid PDF binary buffer", async () => {
    const buffer = await generatePdfReportBuffer({
      title: "OVERALL HEALTH",
      shopDomain: "demo.myshopify.com",
      summary: {
        overallScore: 88,
        seoScore: 85,
        feedScore: 91,
        criticalCount: 1,
        warningCount: 2,
        auditedProducts: 15,
      },
      rows: [
        {
          productTitle: "Demo Product",
          handle: "demo-product",
          domain: "SHOPPING_FEED",
          severity: "CRITICAL",
          ruleCode: "FEED_INVALID_GTIN",
          field: "barcode",
          currentValue: "1234",
          message: "Invalid GTIN check digit",
          recommendation: "Fix barcode",
          detectedAt: "2026-12-22T00:00:00.000Z",
        },
      ],
    });

    expect(buffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(buffer.length).toBeGreaterThan(500);
  });
});
