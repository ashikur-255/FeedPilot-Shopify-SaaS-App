import type { ReactNode } from "react";

export type StatusTone = "critical" | "warning" | "recommendation" | "passed" | "info" | "neutral";

export interface StatusBadgeProps {
  tone: StatusTone;
  children: ReactNode;
}

const TONE_CLASS: Record<StatusTone, string> = {
  critical: "fp-pill fp-pill-critical",
  warning: "fp-pill fp-pill-warning",
  recommendation: "fp-pill fp-pill-recommendation",
  passed: "fp-pill fp-pill-passed",
  info: "fp-pill fp-pill-info",
  neutral: "fp-pill fp-pill-neutral",
};

/**
 * Semantic status pill aligned with FeedPilot diagnostic categories and Shopify Admin clarity.
 */
export function StatusBadge({ tone, children }: StatusBadgeProps) {
  return (
    <span className={TONE_CLASS[tone]} data-tone={tone}>
      {children}
    </span>
  );
}
