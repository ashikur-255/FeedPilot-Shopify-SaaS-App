import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import {
  buildTrendDisplayPoints,
  getIssueDrilldownHref,
  IssueDistributionCard,
  ProductHealthTrendCard,
} from "../../app/components/charts/DashboardCharts";
import {
  ChartCard,
  DataTableShell,
  EmptyState,
  formatFieldLabel,
  KpiCard,
  KpiGridSkeleton,
  StatusBadge,
  TableSkeleton,
} from "../../app/components/ui";

describe("FeedPilot UI design system components", () => {
  it("renders StatusBadge with semantic tone attribute", () => {
    render(<StatusBadge tone="critical">Critical</StatusBadge>);
    const badge = screen.getByText("Critical");
    expect(badge).toHaveAttribute("data-tone", "critical");
    expect(badge).toHaveClass("fp-pill-critical");
  });

  it("renders KpiCard metric state and loading skeleton state", () => {
    const { rerender } = render(
      <KpiCard
        label="Feed Readiness"
        value="84%"
        helperText="Based on 120 audited products"
        badgeLabel="Healthy"
        badgeTone="passed"
      />,
    );

    expect(screen.getByText("Feed Readiness")).toBeInTheDocument();
    expect(screen.getByText("84%")).toBeInTheDocument();
    expect(screen.getByText("Healthy")).toBeInTheDocument();

    rerender(<KpiCard label="Feed Readiness" value="—" loading />);
    expect(screen.getByLabelText("Loading Feed Readiness")).toHaveAttribute("aria-busy", "true");
  });

  it("renders EmptyState with title, description, and optional action", () => {
    render(
      <EmptyState
        title="No catalog issues"
        description="Every audited product meets your configured rules."
        action={<button type="button">Run Audit</button>}
      />,
    );

    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.getByText("No catalog issues")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run Audit" })).toBeInTheDocument();
  });

  it("renders ChartCard states: loading, empty, error, and content", () => {
    const { rerender } = render(
      <ChartCard title="Health Trend" loading>
        <div>Chart content</div>
      </ChartCard>,
    );
    expect(screen.getByLabelText("Loading chart")).toBeInTheDocument();

    rerender(
      <ChartCard title="Health Trend" isEmpty emptyTitle="No trend data">
        <div>Chart content</div>
      </ChartCard>,
    );
    expect(screen.getByText("No trend data")).toBeInTheDocument();

    rerender(
      <ChartCard title="Health Trend" error="Database unavailable">
        <div>Chart content</div>
      </ChartCard>,
    );
    expect(screen.getByText("Database unavailable")).toBeInTheDocument();

    rerender(
      <ChartCard title="Health Trend">
        <div>Chart content</div>
      </ChartCard>,
    );
    expect(screen.getByText("Chart content")).toBeInTheDocument();
  });

  it("renders DataTableShell toolbar, content, footer, and empty/loading states", () => {
    const { rerender } = render(
      <DataTableShell loading>
        <div>Table rows</div>
      </DataTableShell>,
    );
    expect(screen.getByLabelText("Loading table rows")).toBeInTheDocument();

    rerender(
      <DataTableShell isEmpty emptyTitle="No products match">
        <div>Table rows</div>
      </DataTableShell>,
    );
    expect(screen.getByText("No products match")).toBeInTheDocument();

    rerender(
      <DataTableShell toolbar={<div>Toolbar</div>} footer={<div>Footer</div>}>
        <div>Table rows</div>
      </DataTableShell>,
    );
    expect(screen.getByText("Toolbar")).toBeInTheDocument();
    expect(screen.getByText("Table rows")).toBeInTheDocument();
    expect(screen.getByText("Footer")).toBeInTheDocument();
  });

  it("renders standalone KpiGridSkeleton and TableSkeleton", () => {
    render(
      <>
        <KpiGridSkeleton count={3} />
        <TableSkeleton rows={2} columns={3} />
      </>,
    );
    expect(screen.getByLabelText("Loading metrics")).toBeInTheDocument();
    expect(screen.getByLabelText("Loading table rows")).toBeInTheDocument();
  });

  it("disambiguates same-day audit runs in buildTrendDisplayPoints", () => {
    const sameDayPoints = buildTrendDisplayPoints([
      {
        date: "2026-12-22",
        completedAt: "2026-12-22T09:10:00.000Z",
        overall: 70,
        seo: 65,
        feed: 75,
      },
      {
        date: "2026-12-22",
        completedAt: "2026-12-22T14:25:00.000Z",
        overall: 73,
        seo: 68,
        feed: 77,
      },
    ]);

    expect(sameDayPoints.map((p) => p.axisLabel)).toEqual(["09:10", "14:25"]);
    expect(new Set(sameDayPoints.map((p) => p.axisLabel)).size).toBe(2);

    const multiDayPoints = buildTrendDisplayPoints([
      {
        date: "2026-12-20",
        completedAt: "2026-12-20T10:00:00.000Z",
        overall: 68,
        seo: 62,
        feed: 72,
      },
      {
        date: "2026-12-22",
        completedAt: "2026-12-22T14:25:00.000Z",
        overall: 73,
        seo: 68,
        feed: 77,
      },
    ]);

    expect(multiDayPoints.map((p) => p.axisLabel)).toEqual(["Dec 20", "Dec 22"]);
  });

  it("renders interactive controls in ProductHealthTrendCard", () => {
    const previousResizeObserver = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };

    try {
      render(
        <MemoryRouter>
          <ProductHealthTrendCard
            data={[
              {
                id: "a1",
                date: "2026-12-22",
                completedAt: "2026-12-22T09:10:00.000Z",
                overall: 70,
                seo: 64,
                feed: 75,
                auditedProducts: 50,
                criticalCount: 72,
                warningCount: 480,
                passedCount: 830,
                triggerType: "MANUAL",
              },
              {
                id: "a2",
                date: "2026-12-22",
                completedAt: "2026-12-22T14:25:00.000Z",
                overall: 73,
                seo: 68,
                feed: 77,
                auditedProducts: 50,
                criticalCount: 66,
                warningCount: 470,
                passedCount: 854,
                triggerType: "MANUAL",
              },
            ]}
          />
        </MemoryRouter>,
      );

      expect(screen.getByText("Product Health Trend")).toBeInTheDocument();
      expect(screen.getByText("73%")).toBeInTheDocument();
      expect(screen.getByText("+3 pts")).toBeInTheDocument();
      expect(
        screen.getByText("To reach 80% target: SEO +12 pts · Feed +3 pts"),
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: /SEO Health/i }));
      expect(screen.getByRole("button", { name: /SEO Health/i })).toHaveAttribute(
        "aria-pressed",
        "true",
      );

      fireEvent.click(screen.getByRole("button", { name: "Issues" }));
      expect(screen.getByText("Critical")).toBeInTheDocument();
      expect(screen.getByText("66")).toBeInTheDocument();
      expect(screen.getByText("-6")).toBeInTheDocument();
    } finally {
      globalThis.ResizeObserver = previousResizeObserver;
    }
  });

  it("filters domains and builds drilldown links in IssueDistributionCard", () => {
    const previousResizeObserver = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };

    try {
      expect(getIssueDrilldownHref("ALL", "CRITICAL")).toBe("/app/issues?severity=CRITICAL");
      expect(getIssueDrilldownHref("SEO", "WARNING")).toBe(
        "/app/issues?domain=SEO&severity=WARNING",
      );
      expect(getIssueDrilldownHref("ALL", "PASSED")).toBe("/app/products?auditStatus=PASSED");

      render(
        <MemoryRouter>
          <IssueDistributionCard
            hasAudits
            dataByDomain={{
              ALL: [
                { key: "CRITICAL", name: "Critical", count: 66, color: "#DC5252" },
                { key: "WARNING", name: "Warnings", count: 470, color: "#E9A23B" },
                { key: "RECOMMENDATION", name: "Recommendations", count: 53, color: "#2563EB" },
                { key: "PASSED", name: "Passed Checks", count: 856, color: "#16A36A" },
              ],
              SEO: [
                { key: "CRITICAL", name: "Critical", count: 66, color: "#DC5252" },
                { key: "WARNING", name: "Warnings", count: 34, color: "#E9A23B" },
                { key: "RECOMMENDATION", name: "Recommendations", count: 3, color: "#2563EB" },
              ],
              SHOPPING_FEED: [
                { key: "CRITICAL", name: "Critical", count: 0, color: "#DC5252" },
                { key: "WARNING", name: "Warnings", count: 436, color: "#E9A23B" },
                { key: "RECOMMENDATION", name: "Recommendations", count: 50, color: "#2563EB" },
              ],
            }}
          />
        </MemoryRouter>,
      );

      expect(screen.getByText("Issue Distribution")).toBeInTheDocument();
      expect(
        screen.getByText("59% rule pass rate · 589 open across SEO & Feed"),
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "SEO" }));
      expect(screen.getByText("103 open SEO diagnostics")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Feed" }));
      expect(screen.getByText("486 open Shopping Feed diagnostics")).toBeInTheDocument();
      expect(screen.getByText("0 critical feed issues detected")).toBeInTheDocument();
    } finally {
      globalThis.ResizeObserver = previousResizeObserver;
    }
  });

  it("formats technical field identifiers into readable labels", () => {
    expect(formatFieldLabel("seoTitle")).toBe("SEO Meta Title");
    expect(formatFieldLabel("seoDescription")).toBe("SEO Meta Description");
    expect(formatFieldLabel("variant.identifiers")).toBe("GTIN / MPN");
    expect(formatFieldLabel("customMetaField")).toBe("Custom Meta Field");
  });
});
