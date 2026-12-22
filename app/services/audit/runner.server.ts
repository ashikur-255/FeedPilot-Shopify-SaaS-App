import type { AuditTriggerType } from "@prisma/client";
import prisma from "../../db.server";
import { evaluateProductShoppingFeed } from "./feed-engine";
import { AUDIT_RULES_CATALOG } from "./rules-catalog";
import { computeProductScores } from "./scoring";
import { evaluateProductSeo, findCatalogDuplicates } from "./seo-engine";
import { evaluateStoreHealth } from "./store-engine";
import type { AuditInputProduct } from "./types";

export async function ensureAuditRulesSeeded() {
  for (const rule of AUDIT_RULES_CATALOG) {
    await prisma.auditRule.upsert({
      where: { code: rule.code },
      update: {
        domain: rule.domain,
        severity: rule.severity,
        requirementType: rule.requirementType,
        title: rule.title,
        description: rule.description,
        sourceUrl: rule.sourceUrl ?? null,
        autoFixable: rule.autoFixable,
      },
      create: {
        code: rule.code,
        domain: rule.domain,
        severity: rule.severity,
        requirementType: rule.requirementType,
        title: rule.title,
        description: rule.description,
        sourceUrl: rule.sourceUrl ?? null,
        autoFixable: rule.autoFixable,
      },
    });
  }
}

function toAuditInputProduct(row: {
  id: string;
  shopifyProductId: string;
  title: string;
  handle: string;
  descriptionText: string;
  productType: string;
  vendor: string;
  status: string;
  seoTitle: string;
  seoDescription: string;
  categoryGid: string | null;
  categoryName: string | null;
  onlineStoreUrl: string | null;
  totalInventory: number;
  variants: Array<{
    id: string;
    shopifyVariantId: string;
    title: string;
    sku: string;
    barcode: string;
    price: unknown;
    compareAtPrice: unknown;
    currencyCode: string;
    inventoryQuantity: number;
    availableForSale: boolean;
  }>;
  images: Array<{
    id: string;
    url: string;
    altText: string;
    width: number | null;
    height: number | null;
  }>;
}): AuditInputProduct {
  return {
    id: row.id,
    shopifyProductId: row.shopifyProductId,
    title: row.title,
    handle: row.handle,
    descriptionText: row.descriptionText,
    productType: row.productType,
    vendor: row.vendor,
    status: row.status,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    categoryGid: row.categoryGid,
    categoryName: row.categoryName,
    onlineStoreUrl: row.onlineStoreUrl,
    totalInventory: row.totalInventory,
    variants: row.variants.map((v) => ({
      id: v.id,
      shopifyVariantId: v.shopifyVariantId,
      title: v.title,
      sku: v.sku,
      barcode: v.barcode,
      price: Number(v.price),
      compareAtPrice: v.compareAtPrice !== null ? Number(v.compareAtPrice) : null,
      currencyCode: v.currencyCode,
      inventoryQuantity: v.inventoryQuantity,
      availableForSale: v.availableForSale,
    })),
    images: row.images.map((img) => ({
      id: img.id,
      url: img.url,
      altText: img.altText,
      width: img.width,
      height: img.height,
    })),
  };
}

/**
 * Executes a full shop catalog audit respecting the active plan's product limit,
 * persisting Audit, AuditIssue, Product scores, and critical Notifications.
 */
export async function runShopAudit(shopId: string, triggerType: AuditTriggerType = "MANUAL") {
  await ensureAuditRulesSeeded();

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

  if (!shop) {
    throw new Error("Shop not found for audit");
  }

  const runningAudit = await prisma.audit.findFirst({
    where: {
      shopId,
      status: { in: ["QUEUED", "RUNNING"] },
      startedAt: { gt: new Date(Date.now() - 10 * 60 * 1000) },
    },
  });

  if (runningAudit) {
    throw new Error("An audit is already running for this store.");
  }

  const productLimit = shop.subscriptions[0]?.productLimit ?? 50;
  const totalProducts = await prisma.product.count({
    where: { shopId, deletedAt: null },
  });

  const auditRecord = await prisma.audit.create({
    data: {
      shopId,
      triggerType,
      status: "RUNNING",
      totalProducts,
    },
  });

  try {
    const dbProducts = await prisma.product.findMany({
      where: { shopId, deletedAt: null },
      include: {
        variants: { orderBy: { position: "asc" } },
        images: { orderBy: { position: "asc" } },
      },
      orderBy: { updatedAt: "desc" },
      take: productLimit,
    });

    const inputs = dbProducts.map(toAuditInputProduct);
    const duplicates = findCatalogDuplicates(inputs);

    let criticalCount = 0;
    let warningCount = 0;
    let recommendationCount = 0;
    let passedCount = 0;
    let seoSum = 0;
    let feedSum = 0;
    let overallSum = 0;
    let criticalProducts = 0;

    // Close previous open issues for re-audited products
    const auditedIds = inputs.map((p) => p.id);
    if (auditedIds.length > 0) {
      await prisma.auditIssue.updateMany({
        where: { shopId, productId: { in: auditedIds }, status: "OPEN" },
        data: { status: "FIXED", resolvedAt: new Date() },
      });
    }

    const issueRows: Array<{
      shopId: string;
      auditId: string;
      productId: string;
      variantId: string | null;
      ruleCode: string;
      domain: "SEO" | "SHOPPING_FEED";
      severity: "CRITICAL" | "WARNING" | "RECOMMENDATION" | "PASSED";
      status: "OPEN";
      field: string;
      currentValue: string | null;
      message: string;
      recommendation: string;
    }> = [];

    for (const input of inputs) {
      const evaluated = evaluateSingleInputProduct(
        input,
        duplicates,
        shop.currencyCode,
        shop.primaryDomain,
      );

      seoSum += evaluated.scores.seoScore;
      feedSum += evaluated.scores.feedScore;
      overallSum += evaluated.scores.overallScore;
      if (evaluated.scores.auditStatus === "CRITICAL") criticalProducts += 1;

      passedCount += evaluated.passedCount;

      for (const finding of evaluated.findings) {
        if (finding.severity === "CRITICAL") criticalCount += 1;
        else if (finding.severity === "WARNING") warningCount += 1;
        else if (finding.severity === "RECOMMENDATION") recommendationCount += 1;

        issueRows.push({
          shopId,
          auditId: auditRecord.id,
          productId: input.id,
          variantId: finding.variantId ?? null,
          ruleCode: finding.ruleCode,
          domain: finding.domain === "SEO" ? "SEO" : "SHOPPING_FEED",
          severity: finding.severity,
          status: "OPEN",
          field: finding.field,
          currentValue: finding.currentValue ?? null,
          message: finding.message,
          recommendation: finding.recommendation,
        });
      }

      await prisma.product.update({
        where: { id: input.id },
        data: {
          seoScore: evaluated.scores.seoScore,
          feedScore: evaluated.scores.feedScore,
          overallScore: evaluated.scores.overallScore,
          auditStatus: evaluated.scores.auditStatus,
          lastAuditedAt: new Date(),
        },
      });
    }

    if (issueRows.length > 0) {
      await prisma.auditIssue.createMany({ data: issueRows });
    }

    const auditedProducts = inputs.length;
    const avgSeo = auditedProducts > 0 ? Math.round(seoSum / auditedProducts) : 0;
    const avgFeed = auditedProducts > 0 ? Math.round(feedSum / auditedProducts) : 0;
    const avgOverall = auditedProducts > 0 ? Math.round(overallSum / auditedProducts) : 0;

    const storeReport = evaluateStoreHealth({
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

    const completedAudit = await prisma.audit.update({
      where: { id: auditRecord.id },
      data: {
        status: "COMPLETED",
        auditedProducts,
        seoScore: avgSeo,
        feedScore: avgFeed,
        overallScore: avgOverall,
        storeHealthScore: storeReport.score,
        criticalCount,
        warningCount,
        recommendationCount,
        passedCount,
        completedAt: new Date(),
      },
    });

    if (criticalCount > 0) {
      await prisma.notification.create({
        data: {
          shopId,
          type: "AUDIT_CRITICAL_ISSUES",
          severity: "CRITICAL",
          title: `${criticalCount} critical catalog issue(s) detected`,
          message: `Audit #${completedAudit.id.slice(-6)} evaluated ${auditedProducts} product(s) with an overall score of ${avgOverall}/100.`,
        },
      });
    }

    return completedAudit;
  } catch (error) {
    await prisma.audit.update({
      where: { id: auditRecord.id },
      data: {
        status: "FAILED",
        errorMessage: error instanceof Error ? error.message : "Audit failed",
        completedAt: new Date(),
      },
    });
    throw error;
  }
}

function evaluateSingleInputProduct(
  input: AuditInputProduct,
  duplicates: ReturnType<typeof findCatalogDuplicates>,
  currencyCode: string,
  primaryDomain: string | null,
) {
  const seoResult = evaluateProductSeo(input, duplicates);
  const feedResult = evaluateProductShoppingFeed(input, currencyCode, primaryDomain);
  const findings = [...seoResult.findings, ...feedResult.findings];
  const scores = computeProductScores(seoResult.findings, feedResult.findings);

  return {
    findings,
    scores,
    passedCount: seoResult.passedRuleCodes.length + feedResult.passedRuleCodes.length,
  };
}

/**
 * Re-evaluates a single product after merchant edits or webhook updates.
 */
export async function auditSingleProduct(
  shopId: string,
  productId: string,
  triggerType: AuditTriggerType = "WEBHOOK",
) {
  await ensureAuditRulesSeeded();

  const shop = await prisma.shop.findUnique({ where: { id: shopId } });
  if (!shop) throw new Error("Shop not found");

  const allTitlesAndDescs = await prisma.product.findMany({
    where: { shopId, deletedAt: null },
    select: { id: true, seoTitle: true, seoDescription: true },
  });

  const duplicateTitles = new Set<string>();
  const duplicateDescs = new Set<string>();
  const titleCounts = new Map<string, number>();
  const descCounts = new Map<string, number>();

  for (const row of allTitlesAndDescs) {
    const t = row.seoTitle.trim().toLowerCase();
    if (t) titleCounts.set(t, (titleCounts.get(t) ?? 0) + 1);
    const d = row.seoDescription.trim().toLowerCase();
    if (d) descCounts.set(d, (descCounts.get(d) ?? 0) + 1);
  }
  for (const [val, count] of titleCounts.entries()) {
    if (count > 1) duplicateTitles.add(val);
  }
  for (const [val, count] of descCounts.entries()) {
    if (count > 1) duplicateDescs.add(val);
  }

  const productRow = await prisma.product.findFirst({
    where: { id: productId, shopId, deletedAt: null },
    include: {
      variants: { orderBy: { position: "asc" } },
      images: { orderBy: { position: "asc" } },
    },
  });

  if (!productRow) return null;

  const input = toAuditInputProduct(productRow);
  const evaluated = evaluateSingleInputProduct(
    input,
    { duplicateSeoTitles: duplicateTitles, duplicateSeoDescriptions: duplicateDescs },
    shop.currencyCode,
    shop.primaryDomain,
  );

  const auditRecord = await prisma.audit.create({
    data: {
      shopId,
      triggerType,
      status: "COMPLETED",
      totalProducts: allTitlesAndDescs.length,
      auditedProducts: 1,
      seoScore: evaluated.scores.seoScore,
      feedScore: evaluated.scores.feedScore,
      overallScore: evaluated.scores.overallScore,
      criticalCount: evaluated.findings.filter((f) => f.severity === "CRITICAL").length,
      warningCount: evaluated.findings.filter((f) => f.severity === "WARNING").length,
      recommendationCount: evaluated.findings.filter((f) => f.severity === "RECOMMENDATION").length,
      passedCount: evaluated.passedCount,
      completedAt: new Date(),
    },
  });

  await prisma.$transaction(async (tx) => {
    await tx.auditIssue.updateMany({
      where: { shopId, productId: productRow.id, status: "OPEN" },
      data: { status: "FIXED", resolvedAt: new Date() },
    });

    if (evaluated.findings.length > 0) {
      await tx.auditIssue.createMany({
        data: evaluated.findings.map((finding) => ({
          shopId,
          auditId: auditRecord.id,
          productId: productRow.id,
          variantId: finding.variantId ?? null,
          ruleCode: finding.ruleCode,
          domain: finding.domain === "SEO" ? "SEO" : "SHOPPING_FEED",
          severity: finding.severity,
          status: "OPEN",
          field: finding.field,
          currentValue: finding.currentValue ?? null,
          message: finding.message,
          recommendation: finding.recommendation,
        })),
      });
    }

    await tx.product.update({
      where: { id: productRow.id },
      data: {
        seoScore: evaluated.scores.seoScore,
        feedScore: evaluated.scores.feedScore,
        overallScore: evaluated.scores.overallScore,
        auditStatus: evaluated.scores.auditStatus,
        lastAuditedAt: new Date(),
      },
    });
  });

  return evaluated;
}
