import type { ReactNode } from "react";
import { EmptyState } from "./EmptyState";
import { ChartSkeleton } from "./LoadingSkeletons";

export interface ChartCardProps {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  footer?: ReactNode;
  loading?: boolean;
  error?: string | null;
  isEmpty?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  height?: number;
  children: ReactNode;
}

/**
 * Standardized analytics chart container supporting loading, error, and empty states.
 */
export function ChartCard({
  title,
  subtitle,
  action,
  footer,
  loading = false,
  error = null,
  isEmpty = false,
  emptyTitle = "No audit data yet",
  emptyDescription = "Run a catalog sync and audit to populate this chart with store diagnostics.",
  height = 240,
  children,
}: ChartCardProps) {
  if (loading) {
    return <ChartSkeleton height={height} />;
  }

  return (
    <section className="fp-card fp-chart-card">
      <div className="fp-card-header">
        <div>
          <h3 className="fp-card-title">{title}</h3>
          {subtitle ? <p className="fp-card-subtitle">{subtitle}</p> : null}
        </div>
        {action}
      </div>

      {error ? (
        <s-banner tone="critical" heading="Unable to load chart">
          {error}
        </s-banner>
      ) : isEmpty ? (
        <EmptyState title={emptyTitle} description={emptyDescription} />
      ) : (
        <div className="fp-chart-card-body" style={{ width: "100%", minHeight: height }}>
          {children}
        </div>
      )}

      {!isEmpty && !error && footer ? <div className="fp-chart-footer">{footer}</div> : null}
    </section>
  );
}
