import type { ProductAuditStatus } from "@prisma/client";
import type { AuditFinding } from "./types";

function penaltyForSeverity(severity: AuditFinding["severity"]): number {
  switch (severity) {
    case "CRITICAL":
      return 20;
    case "WARNING":
      return 8;
    case "RECOMMENDATION":
      return 3;
    case "PASSED":
    default:
      return 0;
  }
}

export function computeDomainScore(findings: AuditFinding[]): number {
  // Deduplicate repeated per-variant findings of the same ruleCode with diminishing penalty
  const seenRuleCounts = new Map<string, number>();
  let totalPenalty = 0;

  for (const finding of findings) {
    const count = seenRuleCounts.get(finding.ruleCode) ?? 0;
    seenRuleCounts.set(finding.ruleCode, count + 1);
    const base = penaltyForSeverity(finding.severity);
    totalPenalty += count === 0 ? base : Math.ceil(base * 0.25);
  }

  return Math.max(0, Math.min(100, 100 - totalPenalty));
}

export function computeProductScores(
  seoFindings: AuditFinding[],
  feedFindings: AuditFinding[],
): {
  seoScore: number;
  feedScore: number;
  overallScore: number;
  auditStatus: ProductAuditStatus;
} {
  const seoScore = computeDomainScore(seoFindings);
  const feedScore = computeDomainScore(feedFindings);
  const overallScore = Math.round(seoScore * 0.45 + feedScore * 0.55);

  const all = [...seoFindings, ...feedFindings];
  const hasCritical = all.some((f) => f.severity === "CRITICAL");
  const hasWarning = all.some((f) => f.severity === "WARNING");

  let auditStatus: ProductAuditStatus = "PASSED";
  if (hasCritical) {
    auditStatus = "CRITICAL";
  } else if (hasWarning || overallScore < 85) {
    auditStatus = "NEEDS_ATTENTION";
  }

  return {
    seoScore,
    feedScore,
    overallScore,
    auditStatus,
  };
}
