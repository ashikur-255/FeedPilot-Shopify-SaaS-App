import { describe, expect, it } from "vitest";
import { computeDomainScore, computeProductScores } from "../../app/services/audit/scoring";
import type { AuditFinding } from "../../app/services/audit/types";

describe("Health Scoring Engine", () => {
  it("calculates domain and weighted overall scores deterministically", () => {
    const seoFindings: AuditFinding[] = [
      {
        ruleCode: "SEO_MISSING_TITLE",
        domain: "SEO",
        severity: "CRITICAL",
        requirementType: "BEST_PRACTICE",
        field: "seoTitle",
        message: "Missing",
        recommendation: "Fix",
      },
    ];
    const feedFindings: AuditFinding[] = [
      {
        ruleCode: "FEED_MISSING_BRAND",
        domain: "SHOPPING_FEED",
        severity: "WARNING",
        requirementType: "CONDITIONAL",
        field: "vendor",
        message: "Missing vendor",
        recommendation: "Add vendor",
      },
    ];

    expect(computeDomainScore(seoFindings)).toBe(80);
    expect(computeDomainScore(feedFindings)).toBe(92);

    const scores = computeProductScores(seoFindings, feedFindings);
    expect(scores.seoScore).toBe(80);
    expect(scores.feedScore).toBe(92);
    expect(scores.overallScore).toBe(Math.round(80 * 0.45 + 92 * 0.55));
    expect(scores.auditStatus).toBe("CRITICAL");
  });

  it("caps scores cleanly at 0..100", () => {
    const manyCriticals = Array.from({ length: 10 }, (_, idx) => ({
      ruleCode: `RULE_${idx}`,
      domain: "SEO" as const,
      severity: "CRITICAL" as const,
      requirementType: "MANDATORY" as const,
      field: "title",
      message: "Error",
      recommendation: "Fix",
    }));

    expect(computeDomainScore(manyCriticals)).toBe(0);
    expect(computeDomainScore([])).toBe(100);
  });
});
