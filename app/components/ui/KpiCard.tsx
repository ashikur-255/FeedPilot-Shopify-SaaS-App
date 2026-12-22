import type { ReactNode } from "react";
import { StatusBadge, type StatusTone } from "./StatusBadge";

export interface KpiCardProps {
  label: string;
  value: string | number;
  helperText?: string;
  badgeLabel?: string;
  badgeTone?: StatusTone;
  icon?: ReactNode;
  loading?: boolean;
}

/**
 * Clean enterprise metric card with tabular numerals and optional loading skeleton.
 */
export function KpiCard({
  label,
  value,
  helperText,
  badgeLabel,
  badgeTone = "neutral",
  icon,
  loading = false,
}: KpiCardProps) {
  if (loading) {
    return (
      <div className="fp-card" aria-busy="true" aria-label={`Loading ${label}`}>
        <div className="fp-skeleton" style={{ height: 14, width: "55%", marginBottom: 12 }} />
        <div className="fp-skeleton" style={{ height: 28, width: "40%", marginBottom: 10 }} />
        <div className="fp-skeleton" style={{ height: 12, width: "75%" }} />
      </div>
    );
  }

  return (
    <div className="fp-card">
      <div className="fp-kpi-label">
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          {icon}
          {label}
        </span>
        {badgeLabel ? <StatusBadge tone={badgeTone}>{badgeLabel}</StatusBadge> : null}
      </div>
      <p className="fp-kpi-value">{value}</p>
      {helperText ? <p className="fp-kpi-meta">{helperText}</p> : null}
    </div>
  );
}
