import { useId, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ArrowRight } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartCard } from "../ui/ChartCard";

export type IssueDomainFilter = "ALL" | "SEO" | "SHOPPING_FEED";

export interface IssueDistributionDatum {
  key?: "CRITICAL" | "WARNING" | "RECOMMENDATION" | "PASSED";
  name: string;
  count: number;
  color: string;
}

export interface IssueDistributionByDomain {
  ALL: IssueDistributionDatum[];
  SEO: IssueDistributionDatum[];
  SHOPPING_FEED: IssueDistributionDatum[];
}

export interface HealthTrendDatum {
  id?: string;
  completedAt?: string;
  date: string;
  overall: number;
  seo: number;
  feed: number;
  auditedProducts?: number;
  criticalCount?: number;
  warningCount?: number;
  recommendationCount?: number;
  passedCount?: number;
  triggerType?: string;
}

export interface TrendDisplayPoint extends HealthTrendDatum {
  runNumber: number;
  axisLabel: string;
  fullTimestamp: string;
  triggerLabel: string;
  critical: number;
  warnings: number;
  passed: number;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const TRIGGER_LABELS: Record<string, string> = {
  MANUAL: "Manual Audit",
  SCHEDULED: "Scheduled Audit",
  WEBHOOK: "Webhook Trigger",
  PRODUCT_EDIT: "Product Edit",
};

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function parseIsoParts(rawIso: string): {
  dayKey: string;
  shortDay: string;
  fullDay: string;
  hm: string;
  hms: string;
  hasExplicitTime: boolean;
} {
  const parsed = new Date(rawIso);
  if (Number.isNaN(parsed.getTime())) {
    return {
      dayKey: rawIso.slice(0, 10) || "Run",
      shortDay: rawIso.slice(0, 10) || "Run",
      fullDay: rawIso.slice(0, 10) || "Run",
      hm: "00:00",
      hms: "00:00:00",
      hasExplicitTime: false,
    };
  }

  const year = parsed.getUTCFullYear();
  const monthName = MONTHS[parsed.getUTCMonth()] ?? "Jan";
  const day = parsed.getUTCDate();
  const hh = pad2(parsed.getUTCHours());
  const mm = pad2(parsed.getUTCMinutes());
  const ss = pad2(parsed.getUTCSeconds());

  return {
    dayKey: `${year}-${pad2(parsed.getUTCMonth() + 1)}-${pad2(day)}`,
    shortDay: `${monthName} ${day}`,
    fullDay: `${monthName} ${day}, ${year}`,
    hm: `${hh}:${mm}`,
    hms: `${hh}:${mm}:${ss}`,
    hasExplicitTime: rawIso.includes("T") && !rawIso.endsWith("T00:00:00.000Z"),
  };
}

/**
 * Normalizes audit run timestamps into non-colliding X-axis ticks and deterministic tooltip timestamps.
 */
export function buildTrendDisplayPoints(data: HealthTrendDatum[]): TrendDisplayPoint[] {
  const parsedRows = data.map((item) => {
    const iso = item.completedAt || (item.date ? `${item.date}T00:00:00.000Z` : "");
    return { item, parts: parseIsoParts(iso) };
  });

  const dayCounts = new Map<string, number>();
  const hmCounts = new Map<string, number>();
  for (const row of parsedRows) {
    dayCounts.set(row.parts.dayKey, (dayCounts.get(row.parts.dayKey) ?? 0) + 1);
    const dayHm = `${row.parts.dayKey} ${row.parts.hm}`;
    hmCounts.set(dayHm, (hmCounts.get(dayHm) ?? 0) + 1);
  }

  const uniqueDays = dayCounts.size;
  const labelSeen = new Map<string, number>();

  return parsedRows.map(({ item, parts }, idx) => {
    const runNumber = idx + 1;
    const sameMinuteCount = hmCounts.get(`${parts.dayKey} ${parts.hm}`) ?? 1;
    const multipleOnDay = (dayCounts.get(parts.dayKey) ?? 1) > 1;

    let candidate: string;
    if (uniqueDays <= 1 && parsedRows.length > 1) {
      if (!parts.hasExplicitTime) {
        candidate = `Run #${runNumber}`;
      } else if (sameMinuteCount > 1) {
        candidate = parts.hms;
      } else {
        candidate = parts.hm;
      }
    } else if (multipleOnDay && parts.hasExplicitTime) {
      candidate = `${parts.shortDay} · ${parts.hm}`;
    } else {
      candidate = parts.shortDay;
    }

    const prevSeen = labelSeen.get(candidate) ?? 0;
    labelSeen.set(candidate, prevSeen + 1);
    const axisLabel = prevSeen > 0 ? `${candidate} (#${runNumber})` : candidate;

    const fullTimestamp = parts.hasExplicitTime
      ? `${parts.fullDay} · ${parts.hm} UTC`
      : parts.fullDay;

    return {
      ...item,
      runNumber,
      axisLabel,
      fullTimestamp,
      triggerLabel: TRIGGER_LABELS[item.triggerType ?? ""] ?? "Catalog Audit",
      critical: item.criticalCount ?? 0,
      warnings: item.warningCount ?? 0,
      passed: item.passedCount ?? 0,
    };
  });
}

function formatDeltaBadge(
  delta: number | null,
  unit: string,
  higherIsBetter = true,
): { text: string; toneClass: string } {
  if (delta === null) {
    return { text: "Baseline", toneClass: "fp-trend-delta-flat" };
  }
  if (delta === 0) {
    return { text: "Steady", toneClass: "fp-trend-delta-flat" };
  }
  const improved = higherIsBetter ? delta > 0 : delta < 0;
  const sign = delta > 0 ? "+" : "";
  return {
    text: `${sign}${delta}${unit}`,
    toneClass: improved ? "fp-trend-delta-up" : "fp-trend-delta-down",
  };
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number;
    color?: string;
    payload?: TrendDisplayPoint;
  }>;
  mode: "scores" | "issues";
}

function HealthTrendTooltip({ active, payload, mode }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="fp-chart-tooltip">
      <div className="fp-chart-tooltip-header">
        <span>
          Run #{point.runNumber} · {point.fullTimestamp}
        </span>
      </div>
      {mode === "scores" ? (
        <>
          <div className="fp-chart-tooltip-row">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span className="fp-trend-dot" style={{ background: "#1B2A4A" }} />
              Overall Catalog
            </span>
            <strong className="fp-tabular">{point.overall}%</strong>
          </div>
          <div className="fp-chart-tooltip-row">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span className="fp-trend-dot" style={{ background: "#2563EB" }} />
              SEO Health
            </span>
            <strong className="fp-tabular">{point.seo}%</strong>
          </div>
          <div className="fp-chart-tooltip-row">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span className="fp-trend-dot" style={{ background: "#16A36A" }} />
              Shopping Feed
            </span>
            <strong className="fp-tabular">{point.feed}%</strong>
          </div>
        </>
      ) : (
        <>
          <div className="fp-chart-tooltip-row">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span className="fp-trend-dot" style={{ background: "#DC5252" }} />
              Critical Issues
            </span>
            <strong className="fp-tabular">{point.critical}</strong>
          </div>
          <div className="fp-chart-tooltip-row">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span className="fp-trend-dot" style={{ background: "#E9A23B" }} />
              Warnings
            </span>
            <strong className="fp-tabular">{point.warnings}</strong>
          </div>
          <div className="fp-chart-tooltip-row">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span className="fp-trend-dot" style={{ background: "#16A36A" }} />
              Passed Checks
            </span>
            <strong className="fp-tabular">{point.passed}</strong>
          </div>
        </>
      )}
      <div className="fp-chart-tooltip-meta">
        <div>
          {point.triggerLabel}
          {point.auditedProducts ? ` · ${point.auditedProducts} products` : ""}
        </div>
        {mode === "scores" && (point.critical > 0 || point.warnings > 0 || point.passed > 0) ? (
          <div>
            {point.critical} critical · {point.warnings} warnings · {point.passed} passed
          </div>
        ) : null}
      </div>
    </div>
  );
}

interface DistributionTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload?: IssueDistributionDatum & { sharePct?: number };
  }>;
}

function IssueDistributionTooltip({ active, payload }: DistributionTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="fp-chart-tooltip" style={{ minWidth: 190 }}>
      <div className="fp-chart-tooltip-row">
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
          <span className="fp-trend-dot" style={{ background: item.color }} />
          {item.name}
        </span>
        <strong className="fp-tabular">{item.count.toLocaleString()}</strong>
      </div>
      {typeof item.sharePct === "number" ? (
        <div className="fp-chart-tooltip-meta">
          {item.sharePct}% of {item.key === "PASSED" ? "evaluated checks" : "displayed items"} ·
          Click to inspect
        </div>
      ) : null}
    </div>
  );
}

export function getIssueDrilldownHref(
  domain: IssueDomainFilter,
  key?: IssueDistributionDatum["key"],
): string {
  if (key === "PASSED") {
    return "/app/products?auditStatus=PASSED";
  }
  const params = new URLSearchParams();
  if (domain !== "ALL") {
    params.set("domain", domain);
  }
  if (key) {
    params.set("severity", key);
  }
  const qs = params.toString();
  return qs ? `/app/issues?${qs}` : "/app/issues";
}

export function IssueDistributionChart({
  data,
  height = 202,
  onSelectBar,
}: {
  data: Array<IssueDistributionDatum & { sharePct?: number }>;
  height?: number;
  onSelectBar?: (entry: IssueDistributionDatum) => void;
}) {
  const uid = useId().replace(/:/g, "");

  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 20, right: 16, left: 0, bottom: 2 }}>
          <defs>
            {data.map((entry, idx) => (
              <linearGradient
                key={`${entry.name}-${idx}`}
                id={`dist-bar-${uid}-${idx}`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="0%" stopColor={entry.color} stopOpacity={0.95} />
                <stop offset="100%" stopColor={entry.color} stopOpacity={0.72} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#E7EAF0" vertical={false} />
          <XAxis
            dataKey="name"
            tick={{ fill: "#64748B", fontSize: 11 }}
            axisLine={{ stroke: "#E7EAF0" }}
            tickLine={false}
          />
          <YAxis
            width={42}
            allowDecimals={false}
            tick={{ fill: "#64748B", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "rgba(27, 42, 74, 0.04)" }}
            content={<IssueDistributionTooltip />}
          />
          <Bar
            dataKey="count"
            name="Count"
            radius={[6, 6, 0, 0]}
            maxBarSize={48}
            style={onSelectBar ? { cursor: "pointer" } : undefined}
            onClick={(barData) => {
              if (onSelectBar && barData?.payload) {
                onSelectBar(barData.payload as IssueDistributionDatum);
              }
            }}
          >
            {data.map((entry, idx) => (
              <Cell key={entry.name} fill={`url(#dist-bar-${uid}-${idx})`} />
            ))}
            <LabelList
              dataKey="count"
              position="top"
              fill="#1B2A4A"
              fontSize={11}
              fontWeight={600}
              formatter={(value: unknown) =>
                typeof value === "number" ? value.toLocaleString() : String(value ?? "")
              }
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function IssueDistributionCard({
  dataByDomain,
  hasAudits,
}: {
  dataByDomain: IssueDistributionByDomain;
  hasAudits: boolean;
}) {
  const [domain, setDomain] = useState<IssueDomainFilter>("ALL");
  const navigate = useNavigate();

  const activeItems = dataByDomain[domain];
  const totalDisplayed = activeItems.reduce((sum, item) => sum + item.count, 0);
  const openCount = activeItems
    .filter((item) => item.key !== "PASSED")
    .reduce((sum, item) => sum + item.count, 0);
  const criticalCount = activeItems.find((item) => item.key === "CRITICAL")?.count ?? 0;
  const passedCount = activeItems.find((item) => item.key === "PASSED")?.count ?? 0;
  const passRate =
    domain === "ALL" && openCount + passedCount > 0
      ? Math.round((passedCount / (openCount + passedCount)) * 100)
      : null;

  const enrichedData = useMemo(
    () =>
      activeItems.map((item) => ({
        ...item,
        sharePct: totalDisplayed > 0 ? Math.round((item.count / totalDisplayed) * 100) : 0,
      })),
    [activeItems, totalDisplayed],
  );

  const subtitle = !hasAudits
    ? "Open diagnostics by severity vs passed rule checks"
    : domain === "ALL"
      ? `${passRate ?? 0}% rule pass rate · ${openCount.toLocaleString()} open across SEO & Feed`
      : domain === "SEO"
        ? `${openCount.toLocaleString()} open SEO diagnostics`
        : `${openCount.toLocaleString()} open Shopping Feed diagnostics`;

  const domainLabel = domain === "ALL" ? "" : domain === "SEO" ? "SEO " : "Feed ";

  return (
    <ChartCard
      title="Issue Distribution"
      subtitle={subtitle}
      height={265}
      isEmpty={!hasAudits}
      emptyTitle="No audit metrics yet"
      emptyDescription="Sync your Shopify catalog and run your first audit to view issue distribution."
      action={
        hasAudits ? (
          <div className="fp-segmented" role="group" aria-label="Filter issue distribution domain">
            <button
              type="button"
              className="fp-segmented-btn"
              aria-pressed={domain === "ALL"}
              onClick={() => setDomain("ALL")}
            >
              All
            </button>
            <button
              type="button"
              className="fp-segmented-btn"
              aria-pressed={domain === "SEO"}
              onClick={() => setDomain("SEO")}
            >
              SEO
            </button>
            <button
              type="button"
              className="fp-segmented-btn"
              aria-pressed={domain === "SHOPPING_FEED"}
              onClick={() => setDomain("SHOPPING_FEED")}
            >
              Feed
            </button>
          </div>
        ) : null
      }
      footer={
        <>
          <span>
            {criticalCount > 0
              ? `${criticalCount.toLocaleString()} critical ${domainLabel.toLowerCase()}issues need priority fixes`
              : `0 critical ${domainLabel.toLowerCase()}issues detected`}
          </span>
          <Link className="fp-header-link" to={getIssueDrilldownHref(domain)}>
            Inspect {domainLabel}issues <ArrowRight size={13} />
          </Link>
        </>
      }
    >
      <div
        className={`fp-dist-strip${domain !== "ALL" ? " fp-dist-strip-3" : ""}`}
        role="list"
        aria-label="Issue severity breakdown"
      >
        {enrichedData.map((item) => (
          <Link
            key={item.name}
            role="listitem"
            className="fp-dist-chip"
            to={getIssueDrilldownHref(domain, item.key)}
          >
            <div className="fp-trend-chip-label">
              <span className="fp-trend-dot" style={{ background: item.color }} />
              {item.name === "Passed Checks" ? "Passed" : item.name}
            </div>
            <div className="fp-trend-chip-value-row">
              <span className="fp-trend-chip-value">{item.count.toLocaleString()}</span>
              <span className="fp-trend-delta fp-trend-delta-flat">{item.sharePct}%</span>
            </div>
          </Link>
        ))}
      </div>

      <IssueDistributionChart
        data={enrichedData}
        height={202}
        onSelectBar={(entry) => navigate(getIssueDrilldownHref(domain, entry.key))}
      />
    </ChartCard>
  );
}

export function HealthTrendChart({
  data,
  viewMode = "scores",
  focusedSeries = "all",
  height = 205,
}: {
  data: HealthTrendDatum[];
  viewMode?: "scores" | "issues";
  focusedSeries?: string;
  height?: number;
}) {
  const uid = useId().replace(/:/g, "");
  const points = useMemo(() => buildTrendDisplayPoints(data), [data]);

  const showOverall =
    viewMode === "scores" && (focusedSeries === "all" || focusedSeries === "overall");
  const showSeo = viewMode === "scores" && (focusedSeries === "all" || focusedSeries === "seo");
  const showFeed = viewMode === "scores" && (focusedSeries === "all" || focusedSeries === "feed");

  const showCritical =
    viewMode === "issues" && (focusedSeries === "all" || focusedSeries === "critical");
  const showWarning =
    viewMode === "issues" && (focusedSeries === "all" || focusedSeries === "warning");
  const showPassed = viewMode === "issues" && focusedSeries === "passed";

  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={points} margin={{ top: 10, right: 16, left: 0, bottom: 2 }}>
          <defs>
            <linearGradient id={`grad-overall-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#1B2A4A" stopOpacity={0.14} />
              <stop offset="95%" stopColor="#1B2A4A" stopOpacity={0.01} />
            </linearGradient>
            <linearGradient id={`grad-seo-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#2563EB" stopOpacity={0.16} />
              <stop offset="95%" stopColor="#2563EB" stopOpacity={0.01} />
            </linearGradient>
            <linearGradient id={`grad-feed-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#16A36A" stopOpacity={0.16} />
              <stop offset="95%" stopColor="#16A36A" stopOpacity={0.01} />
            </linearGradient>
            <linearGradient id={`grad-critical-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#DC5252" stopOpacity={0.16} />
              <stop offset="95%" stopColor="#DC5252" stopOpacity={0.01} />
            </linearGradient>
            <linearGradient id={`grad-warning-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#E9A23B" stopOpacity={0.16} />
              <stop offset="95%" stopColor="#E9A23B" stopOpacity={0.01} />
            </linearGradient>
          </defs>

          <CartesianGrid strokeDasharray="3 3" stroke="#E7EAF0" vertical={false} />
          <XAxis
            dataKey="axisLabel"
            tick={{ fill: "#64748B", fontSize: 11 }}
            axisLine={{ stroke: "#E7EAF0" }}
            tickLine={false}
            minTickGap={16}
          />
          <YAxis
            width={42}
            domain={viewMode === "scores" ? [0, 100] : [0, "auto"]}
            allowDecimals={false}
            tickFormatter={(val: number) => (viewMode === "scores" ? `${val}%` : String(val))}
            tick={{ fill: "#64748B", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip content={<HealthTrendTooltip mode={viewMode} />} />

          {viewMode === "scores" ? (
            <ReferenceLine
              y={80}
              stroke="#94A3B8"
              strokeDasharray="4 4"
              label={{
                value: "80% Target",
                position: "insideTopRight",
                fill: "#64748B",
                fontSize: 11,
              }}
            />
          ) : null}

          {showFeed ? (
            <Area
              type="monotone"
              dataKey="feed"
              name="Shopping Feed"
              stroke="#16A36A"
              strokeWidth={2}
              fill={`url(#grad-feed-${uid})`}
              dot={{ r: 3, fill: "#FFFFFF", stroke: "#16A36A", strokeWidth: 2 }}
              activeDot={{ r: 5 }}
            />
          ) : null}

          {showOverall ? (
            <Area
              type="monotone"
              dataKey="overall"
              name="Overall"
              stroke="#1B2A4A"
              strokeWidth={2.25}
              fill={`url(#grad-overall-${uid})`}
              dot={{ r: 3, fill: "#FFFFFF", stroke: "#1B2A4A", strokeWidth: 2 }}
              activeDot={{ r: 5 }}
            />
          ) : null}

          {showSeo ? (
            <Area
              type="monotone"
              dataKey="seo"
              name="SEO"
              stroke="#2563EB"
              strokeWidth={2}
              fill={`url(#grad-seo-${uid})`}
              dot={{ r: 3, fill: "#FFFFFF", stroke: "#2563EB", strokeWidth: 2 }}
              activeDot={{ r: 5 }}
            />
          ) : null}

          {showCritical ? (
            <Area
              type="monotone"
              dataKey="critical"
              name="Critical Issues"
              stroke="#DC5252"
              strokeWidth={2}
              fill={`url(#grad-critical-${uid})`}
              dot={{ r: 3, fill: "#FFFFFF", stroke: "#DC5252", strokeWidth: 2 }}
              activeDot={{ r: 5 }}
            />
          ) : null}

          {showWarning ? (
            <Area
              type="monotone"
              dataKey="warnings"
              name="Warnings"
              stroke="#E9A23B"
              strokeWidth={2}
              fill={`url(#grad-warning-${uid})`}
              dot={{ r: 3, fill: "#FFFFFF", stroke: "#E9A23B", strokeWidth: 2 }}
              activeDot={{ r: 5 }}
            />
          ) : null}

          {showPassed ? (
            <Area
              type="monotone"
              dataKey="passed"
              name="Passed Checks"
              stroke="#16A36A"
              strokeWidth={2}
              fill={`url(#grad-feed-${uid})`}
              dot={{ r: 3, fill: "#FFFFFF", stroke: "#16A36A", strokeWidth: 2 }}
              activeDot={{ r: 5 }}
            />
          ) : null}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ProductHealthTrendCard({ data }: { data: HealthTrendDatum[] }) {
  const [viewMode, setViewMode] = useState<"scores" | "issues">("scores");
  const [focusedSeries, setFocusedSeries] = useState<string>("all");

  const points = useMemo(() => buildTrendDisplayPoints(data), [data]);
  const latest = points[points.length - 1] ?? null;
  const previous = points.length >= 2 ? points[points.length - 2] : null;

  const firstDay = points[0]?.fullTimestamp.split(" · ")[0] ?? "";
  const lastDay = latest?.fullTimestamp.split(" · ")[0] ?? "";
  const spanLabel =
    points.length === 0
      ? "Overall, SEO, and Shopping feed scores across completed audits"
      : firstDay === lastDay
        ? `${lastDay} · ${points.length} completed ${points.length === 1 ? "audit" : "audits"}`
        : `${firstDay} – ${lastDay} · ${points.length} audits`;

  const toggleSeries = (series: string) => {
    setFocusedSeries((prev) => (prev === series ? "all" : series));
  };

  const handleViewChange = (nextMode: "scores" | "issues") => {
    setViewMode(nextMode);
    setFocusedSeries("all");
  };

  const overallDelta = formatDeltaBadge(
    latest && previous ? latest.overall - previous.overall : null,
    " pts",
  );
  const seoDelta = formatDeltaBadge(latest && previous ? latest.seo - previous.seo : null, " pts");
  const feedDelta = formatDeltaBadge(
    latest && previous ? latest.feed - previous.feed : null,
    " pts",
  );

  const criticalDelta = formatDeltaBadge(
    latest && previous ? latest.critical - previous.critical : null,
    "",
    false,
  );
  const warningDelta = formatDeltaBadge(
    latest && previous ? latest.warnings - previous.warnings : null,
    "",
    false,
  );
  const passedDelta = formatDeltaBadge(
    latest && previous ? latest.passed - previous.passed : null,
    "",
    true,
  );

  const seoGap = latest ? Math.max(0, 80 - latest.seo) : 0;
  const feedGap = latest ? Math.max(0, 80 - latest.feed) : 0;

  return (
    <ChartCard
      title="Product Health Trend"
      subtitle={spanLabel}
      height={265}
      isEmpty={data.length === 0}
      emptyTitle="No trend history yet"
      emptyDescription="Completed audits are recorded automatically so you can track catalog improvements over time."
      action={
        data.length > 0 ? (
          <div className="fp-segmented" role="group" aria-label="Trend chart metric view">
            <button
              type="button"
              className="fp-segmented-btn"
              aria-pressed={viewMode === "scores"}
              onClick={() => handleViewChange("scores")}
            >
              Scores %
            </button>
            <button
              type="button"
              className="fp-segmented-btn"
              aria-pressed={viewMode === "issues"}
              onClick={() => handleViewChange("issues")}
            >
              Issues
            </button>
          </div>
        ) : null
      }
      footer={
        latest ? (
          <>
            <span>
              {viewMode === "scores"
                ? seoGap === 0 && feedGap === 0
                  ? "SEO and Shopping Feed scores meet the 80% readiness target."
                  : `To reach 80% target: ${[
                      seoGap > 0 ? `SEO +${seoGap} pts` : null,
                      feedGap > 0 ? `Feed +${feedGap} pts` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}`
                : `Latest run: ${latest.critical} critical · ${latest.warnings} warnings · ${latest.passed} passed checks`}
            </span>
            <Link className="fp-header-link" to="/app/reports?reportType=AUDIT_HISTORY">
              Audit history <ArrowRight size={13} />
            </Link>
          </>
        ) : null
      }
    >
      {latest ? (
        <div className="fp-trend-strip" role="group" aria-label="Filter chart series">
          {viewMode === "scores" ? (
            <>
              <button
                type="button"
                className="fp-trend-chip"
                data-active={focusedSeries === "overall"}
                data-dimmed={focusedSeries !== "all" && focusedSeries !== "overall"}
                aria-pressed={focusedSeries === "overall"}
                onClick={() => toggleSeries("overall")}
              >
                <div className="fp-trend-chip-label">
                  <span className="fp-trend-dot" style={{ background: "#1B2A4A" }} />
                  Overall
                </div>
                <div className="fp-trend-chip-value-row">
                  <span className="fp-trend-chip-value">{latest.overall}%</span>
                  <span className={`fp-trend-delta ${overallDelta.toneClass}`}>
                    {overallDelta.text}
                  </span>
                </div>
              </button>

              <button
                type="button"
                className="fp-trend-chip"
                data-active={focusedSeries === "seo"}
                data-dimmed={focusedSeries !== "all" && focusedSeries !== "seo"}
                aria-pressed={focusedSeries === "seo"}
                onClick={() => toggleSeries("seo")}
              >
                <div className="fp-trend-chip-label">
                  <span className="fp-trend-dot" style={{ background: "#2563EB" }} />
                  SEO Health
                </div>
                <div className="fp-trend-chip-value-row">
                  <span className="fp-trend-chip-value">{latest.seo}%</span>
                  <span className={`fp-trend-delta ${seoDelta.toneClass}`}>{seoDelta.text}</span>
                </div>
              </button>

              <button
                type="button"
                className="fp-trend-chip"
                data-active={focusedSeries === "feed"}
                data-dimmed={focusedSeries !== "all" && focusedSeries !== "feed"}
                aria-pressed={focusedSeries === "feed"}
                onClick={() => toggleSeries("feed")}
              >
                <div className="fp-trend-chip-label">
                  <span className="fp-trend-dot" style={{ background: "#16A36A" }} />
                  Shopping Feed
                </div>
                <div className="fp-trend-chip-value-row">
                  <span className="fp-trend-chip-value">{latest.feed}%</span>
                  <span className={`fp-trend-delta ${feedDelta.toneClass}`}>{feedDelta.text}</span>
                </div>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="fp-trend-chip"
                data-active={focusedSeries === "critical"}
                data-dimmed={focusedSeries !== "all" && focusedSeries !== "critical"}
                aria-pressed={focusedSeries === "critical"}
                onClick={() => toggleSeries("critical")}
              >
                <div className="fp-trend-chip-label">
                  <span className="fp-trend-dot" style={{ background: "#DC5252" }} />
                  Critical
                </div>
                <div className="fp-trend-chip-value-row">
                  <span className="fp-trend-chip-value">{latest.critical}</span>
                  <span className={`fp-trend-delta ${criticalDelta.toneClass}`}>
                    {criticalDelta.text}
                  </span>
                </div>
              </button>

              <button
                type="button"
                className="fp-trend-chip"
                data-active={focusedSeries === "warning"}
                data-dimmed={focusedSeries !== "all" && focusedSeries !== "warning"}
                aria-pressed={focusedSeries === "warning"}
                onClick={() => toggleSeries("warning")}
              >
                <div className="fp-trend-chip-label">
                  <span className="fp-trend-dot" style={{ background: "#E9A23B" }} />
                  Warnings
                </div>
                <div className="fp-trend-chip-value-row">
                  <span className="fp-trend-chip-value">{latest.warnings}</span>
                  <span className={`fp-trend-delta ${warningDelta.toneClass}`}>
                    {warningDelta.text}
                  </span>
                </div>
              </button>

              <button
                type="button"
                className="fp-trend-chip"
                data-active={focusedSeries === "passed"}
                data-dimmed={focusedSeries !== "all" && focusedSeries !== "passed"}
                aria-pressed={focusedSeries === "passed"}
                onClick={() => toggleSeries("passed")}
              >
                <div className="fp-trend-chip-label">
                  <span className="fp-trend-dot" style={{ background: "#16A36A" }} />
                  Passed Checks
                </div>
                <div className="fp-trend-chip-value-row">
                  <span className="fp-trend-chip-value">{latest.passed}</span>
                  <span className={`fp-trend-delta ${passedDelta.toneClass}`}>
                    {passedDelta.text}
                  </span>
                </div>
              </button>
            </>
          )}
        </div>
      ) : null}

      <HealthTrendChart
        data={data}
        viewMode={viewMode}
        focusedSeries={focusedSeries}
        height={202}
      />
    </ChartCard>
  );
}
