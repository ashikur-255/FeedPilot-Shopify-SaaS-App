import prisma from "../../db.server";
import { evaluateStoreHealth } from "../audit/store-engine";

export async function getOverviewDashboardData(shopId: string) {
  const shop = await prisma.shop.findUnique({
    where: { id: shopId },
    include: {
      subscriptions: {
        where: { status: "ACTIVE" },
        orderBy: { updatedAt: "desc" },
        take: 1,
      },
    },
  });
  if (!shop) throw new Error("Shop not found");

  const [
    totalProducts,
    auditedProducts,
    passedProducts,
    criticalProducts,
    latestAudit,
    recentAuditedProducts,
    recentActivities,
    trendAudits,
    topIssuesRaw,
    severityCountsRaw,
  ] = await Promise.all([
    prisma.product.count({ where: { shopId, deletedAt: null } }),
    prisma.product.count({ where: { shopId, deletedAt: null, lastAuditedAt: { not: null } } }),
    prisma.product.count({ where: { shopId, deletedAt: null, auditStatus: "PASSED" } }),
    prisma.product.count({ where: { shopId, deletedAt: null, auditStatus: "CRITICAL" } }),
    prisma.audit.findFirst({
      where: { shopId, status: "COMPLETED" },
      orderBy: { completedAt: "desc" },
    }),
    prisma.product.findMany({
      where: { shopId, deletedAt: null, lastAuditedAt: { not: null } },
      orderBy: { lastAuditedAt: "desc" },
      take: 6,
      select: {
        id: true,
        title: true,
        handle: true,
        overallScore: true,
        seoScore: true,
        feedScore: true,
        auditStatus: true,
        lastAuditedAt: true,
      },
    }),
    prisma.auditHistory.findMany({
      where: { shopId },
      orderBy: { createdAt: "desc" },
      take: 8,
      include: {
        product: { select: { title: true } },
      },
    }),
    prisma.audit.findMany({
      where: { shopId, status: "COMPLETED", auditedProducts: { gt: 0 } },
      orderBy: [{ completedAt: "desc" }, { startedAt: "desc" }],
      take: 14,
      select: {
        id: true,
        triggerType: true,
        auditedProducts: true,
        startedAt: true,
        completedAt: true,
        overallScore: true,
        seoScore: true,
        feedScore: true,
        criticalCount: true,
        warningCount: true,
        recommendationCount: true,
        passedCount: true,
      },
    }),
    prisma.auditIssue.groupBy({
      by: ["ruleCode", "severity", "domain"],
      where: { shopId, status: "OPEN" },
      _count: { id: true },
      orderBy: { _count: { id: "desc" } },
      take: 6,
    }),
    prisma.auditIssue.groupBy({
      by: ["domain", "severity"],
      where: { shopId, status: "OPEN" },
      _count: { id: true },
    }),
  ]);

  const rules = await prisma.auditRule.findMany({
    where: { code: { in: topIssuesRaw.map((item) => item.ruleCode) } },
    select: { code: true, title: true },
  });
  const ruleTitleByCode = new Map(rules.map((r) => [r.code, r.title]));

  const scoreAgg = await prisma.product.aggregate({
    where: { shopId, deletedAt: null, lastAuditedAt: { not: null } },
    _avg: { overallScore: true, seoScore: true, feedScore: true },
  });

  const avgOverall = Math.round(scoreAgg._avg.overallScore ?? 0);
  const avgSeo = Math.round(scoreAgg._avg.seoScore ?? 0);
  const avgFeed = Math.round(scoreAgg._avg.feedScore ?? 0);

  const storeHealth = evaluateStoreHealth({
    shopDomain: shop.shopDomain,
    name: shop.name,
    email: shop.email,
    currencyCode: shop.currencyCode,
    presentmentCurrencies: shop.presentmentCurrencies,
    primaryDomain: shop.primaryDomain,
    storeHealthJson: (shop.storeHealthJson as never) ?? null,
    productStats: {
      totalProducts,
      auditedProducts,
      criticalProducts,
      avgOverallScore: avgOverall,
    },
  });

  const countByDomainSeverity = (domain: "ALL" | "SEO" | "SHOPPING_FEED", severity: string) =>
    severityCountsRaw
      .filter((row) => row.severity === severity && (domain === "ALL" || row.domain === domain))
      .reduce((sum, row) => sum + row._count.id, 0);

  const criticalIssues = countByDomainSeverity("ALL", "CRITICAL");
  const warnings = countByDomainSeverity("ALL", "WARNING");
  const recommendations = countByDomainSeverity("ALL", "RECOMMENDATION");
  const passedChecks = latestAudit?.passedCount ?? 0;

  const issueDistributionAll = [
    { key: "CRITICAL" as const, name: "Critical", count: criticalIssues, color: "#DC5252" },
    { key: "WARNING" as const, name: "Warnings", count: warnings, color: "#E9A23B" },
    {
      key: "RECOMMENDATION" as const,
      name: "Recommendations",
      count: recommendations,
      color: "#2563EB",
    },
    { key: "PASSED" as const, name: "Passed Checks", count: passedChecks, color: "#16A36A" },
  ];

  const issueDistributionByDomain = {
    ALL: issueDistributionAll,
    SEO: [
      {
        key: "CRITICAL" as const,
        name: "Critical",
        count: countByDomainSeverity("SEO", "CRITICAL"),
        color: "#DC5252",
      },
      {
        key: "WARNING" as const,
        name: "Warnings",
        count: countByDomainSeverity("SEO", "WARNING"),
        color: "#E9A23B",
      },
      {
        key: "RECOMMENDATION" as const,
        name: "Recommendations",
        count: countByDomainSeverity("SEO", "RECOMMENDATION"),
        color: "#2563EB",
      },
    ],
    SHOPPING_FEED: [
      {
        key: "CRITICAL" as const,
        name: "Critical",
        count: countByDomainSeverity("SHOPPING_FEED", "CRITICAL"),
        color: "#DC5252",
      },
      {
        key: "WARNING" as const,
        name: "Warnings",
        count: countByDomainSeverity("SHOPPING_FEED", "WARNING"),
        color: "#E9A23B",
      },
      {
        key: "RECOMMENDATION" as const,
        name: "Recommendations",
        count: countByDomainSeverity("SHOPPING_FEED", "RECOMMENDATION"),
        color: "#2563EB",
      },
    ],
  };

  const productLimit = shop.subscriptions[0]?.productLimit ?? 50;

  return {
    shopDomain: shop.shopDomain,
    shopName: shop.name ?? shop.shopDomain,
    planTier: shop.planTier,
    productLimit,
    lastSyncedAt: shop.lastSyncedAt?.toISOString() ?? null,
    kpis: {
      storeHealthScore: storeHealth.score,
      feedReadinessScore: auditedProducts > 0 ? avgFeed : null,
      seoHealthScore: auditedProducts > 0 ? avgSeo : null,
      overallCatalogScore: auditedProducts > 0 ? avgOverall : null,
      totalProducts,
      auditedProducts,
      criticalIssues,
      warnings,
      recommendations,
      passedProducts,
      passedChecks: latestAudit?.passedCount ?? 0,
    },
    issueDistribution: issueDistributionAll,
    issueDistributionByDomain,
    healthTrend: [...trendAudits].reverse().map((a) => {
      const timestamp = (a.completedAt ?? a.startedAt).toISOString();
      return {
        id: a.id,
        completedAt: timestamp,
        date: timestamp.slice(0, 10),
        overall: a.overallScore,
        seo: a.seoScore,
        feed: a.feedScore,
        auditedProducts: a.auditedProducts,
        criticalCount: a.criticalCount,
        warningCount: a.warningCount,
        recommendationCount: a.recommendationCount,
        passedCount: a.passedCount,
        triggerType: a.triggerType,
      };
    }),
    topIssues: topIssuesRaw.map((item) => ({
      ruleCode: item.ruleCode,
      title: ruleTitleByCode.get(item.ruleCode) ?? item.ruleCode,
      severity: item.severity,
      domain: item.domain,
      count: item._count.id,
    })),
    recentAuditedProducts: recentAuditedProducts.map((p) => ({
      ...p,
      lastAuditedAt: p.lastAuditedAt?.toISOString() ?? null,
    })),
    recentActivities: recentActivities.map((act) => ({
      id: act.id,
      action: act.action,
      field: act.field,
      productTitle: act.product?.title ?? "Catalog",
      actorType: act.actorType,
      shopifyResult: act.shopifyResult,
      createdAt: act.createdAt.toISOString(),
    })),
  };
}
