import type { ActorType, Prisma } from "@prisma/client";
import { z } from "zod";
import prisma from "../../db.server";
import { auditSingleProduct } from "../audit/runner.server";
import { isValidGtin } from "../audit/gs1";
import { getShopPlanEntitlements } from "../billing/plans.server";
import { executeShopifyGraphql, type AdminGraphqlClient } from "../shopify/client.server";
import {
  PRODUCT_UPDATE_MUTATION,
  PRODUCT_VARIANTS_BULK_UPDATE_MUTATION,
} from "../shopify/mutations.server";

export const singleProductEditSchema = z.object({
  productId: z.string().min(1),
  title: z.string().trim().min(1, "Title is required").max(255).optional(),
  handle: z
    .string()
    .trim()
    .min(1, "URL handle cannot be empty")
    .regex(/^[a-z0-9-]+$/, "Handle may only contain lowercase letters, numbers, and hyphens")
    .optional(),
  vendor: z.string().trim().max(70).optional(),
  productType: z.string().trim().max(255).optional(),
  seoTitle: z.string().trim().max(255).optional(),
  seoDescription: z.string().trim().max(500).optional(),
  variantId: z.string().optional(),
  barcode: z
    .string()
    .trim()
    .refine((val) => val === "" || isValidGtin(val), {
      message: "Barcode must be blank or a valid GS1 GTIN (8, 12, 13, or 14 digits)",
    })
    .optional(),
  sku: z.string().trim().max(70).optional(),
});

export type SingleProductEditInput = z.infer<typeof singleProductEditSchema>;

export interface FieldDiff {
  field: string;
  label: string;
  previousValue: string;
  newValue: string;
}

export async function applySingleProductEdit(
  shopId: string,
  input: SingleProductEditInput,
  admin: AdminGraphqlClient,
  actorType: ActorType = "MERCHANT",
) {
  const parsed = singleProductEditSchema.parse(input);
  const product = await prisma.product.findFirst({
    where: { id: parsed.productId, shopId, deletedAt: null },
    include: { variants: true },
  });

  if (!product) {
    throw new Error("Product not found for this shop.");
  }

  const diffs: FieldDiff[] = [];
  const productMutationInput: Record<string, unknown> = {
    id: product.shopifyProductId,
  };

  if (parsed.title !== undefined && parsed.title !== product.title) {
    productMutationInput.title = parsed.title;
    diffs.push({
      field: "title",
      label: "Product Title",
      previousValue: product.title,
      newValue: parsed.title,
    });
  }
  if (parsed.handle !== undefined && parsed.handle !== product.handle) {
    productMutationInput.handle = parsed.handle;
    diffs.push({
      field: "handle",
      label: "URL Handle",
      previousValue: product.handle,
      newValue: parsed.handle,
    });
  }
  if (parsed.vendor !== undefined && parsed.vendor !== product.vendor) {
    productMutationInput.vendor = parsed.vendor;
    diffs.push({
      field: "vendor",
      label: "Vendor / Brand",
      previousValue: product.vendor,
      newValue: parsed.vendor,
    });
  }
  if (parsed.productType !== undefined && parsed.productType !== product.productType) {
    productMutationInput.productType = parsed.productType;
    diffs.push({
      field: "productType",
      label: "Product Type",
      previousValue: product.productType,
      newValue: parsed.productType,
    });
  }

  const nextSeoTitle = parsed.seoTitle !== undefined ? parsed.seoTitle : product.seoTitle;
  const nextSeoDesc =
    parsed.seoDescription !== undefined ? parsed.seoDescription : product.seoDescription;

  if (nextSeoTitle !== product.seoTitle || nextSeoDesc !== product.seoDescription) {
    productMutationInput.seo = {
      title: nextSeoTitle,
      description: nextSeoDesc,
    };
    if (nextSeoTitle !== product.seoTitle) {
      diffs.push({
        field: "seoTitle",
        label: "SEO Title",
        previousValue: product.seoTitle,
        newValue: nextSeoTitle,
      });
    }
    if (nextSeoDesc !== product.seoDescription) {
      diffs.push({
        field: "seoDescription",
        label: "SEO Description",
        previousValue: product.seoDescription,
        newValue: nextSeoDesc,
      });
    }
  }

  const targetVariant = parsed.variantId
    ? product.variants.find((v) => v.id === parsed.variantId)
    : product.variants[0];

  const variantUpdateFields: Record<string, unknown> = {};
  if (targetVariant) {
    if (parsed.barcode !== undefined && parsed.barcode !== targetVariant.barcode) {
      variantUpdateFields.barcode = parsed.barcode;
      diffs.push({
        field: "barcode",
        label: `Barcode (${targetVariant.title})`,
        previousValue: targetVariant.barcode,
        newValue: parsed.barcode,
      });
    }
    if (parsed.sku !== undefined && parsed.sku !== targetVariant.sku) {
      variantUpdateFields.inventoryItem = { sku: parsed.sku };
      diffs.push({
        field: "sku",
        label: `SKU (${targetVariant.title})`,
        previousValue: targetVariant.sku,
        newValue: parsed.sku,
      });
    }
  }

  if (diffs.length === 0) {
    return { updated: false, diffs: [], product };
  }

  if (Object.keys(productMutationInput).length > 1) {
    const { data } = await executeShopifyGraphql<{
      productUpdate: {
        userErrors: Array<{ field?: string[]; message: string }>;
      };
    }>(admin, PRODUCT_UPDATE_MUTATION, { product: productMutationInput });

    if (data.productUpdate.userErrors.length > 0) {
      throw new Error(
        data.productUpdate.userErrors[0]?.message || "Shopify rejected productUpdate.",
      );
    }
  }

  if (targetVariant && Object.keys(variantUpdateFields).length > 0) {
    const { data } = await executeShopifyGraphql<{
      productVariantsBulkUpdate: {
        userErrors: Array<{ field?: string[]; message: string }>;
      };
    }>(admin, PRODUCT_VARIANTS_BULK_UPDATE_MUTATION, {
      productId: product.shopifyProductId,
      variants: [{ id: targetVariant.shopifyVariantId, ...variantUpdateFields }],
    });

    if (data.productVariantsBulkUpdate.userErrors.length > 0) {
      throw new Error(
        data.productVariantsBulkUpdate.userErrors[0]?.message ||
          "Shopify rejected productVariantsBulkUpdate.",
      );
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.product.update({
      where: { id: product.id },
      data: {
        ...(parsed.title !== undefined ? { title: parsed.title } : {}),
        ...(parsed.handle !== undefined ? { handle: parsed.handle } : {}),
        ...(parsed.vendor !== undefined ? { vendor: parsed.vendor } : {}),
        ...(parsed.productType !== undefined ? { productType: parsed.productType } : {}),
        seoTitle: nextSeoTitle,
        seoDescription: nextSeoDesc,
      },
    });

    if (targetVariant && Object.keys(variantUpdateFields).length > 0) {
      await tx.productVariant.update({
        where: { id: targetVariant.id },
        data: {
          ...(parsed.barcode !== undefined ? { barcode: parsed.barcode } : {}),
          ...(parsed.sku !== undefined ? { sku: parsed.sku } : {}),
        },
      });
    }

    for (const diff of diffs) {
      await tx.auditHistory.create({
        data: {
          shopId,
          productId: product.id,
          actorType,
          action: "PRODUCT_FIELD_UPDATED",
          field: diff.field,
          previousValue: diff.previousValue,
          newValue: diff.newValue,
          shopifyResult: "SUCCESS",
        },
      });
    }
  });

  await auditSingleProduct(shopId, product.id, "MANUAL");

  return { updated: true, diffs };
}

export const bulkFixRequestSchema = z.object({
  productIds: z.array(z.string().min(1)).min(1, "Select at least one product"),
  operation: z.enum([
    "SET_SEO_TITLE_FROM_TITLE",
    "SET_SEO_DESCRIPTION_FROM_BODY",
    "SET_VENDOR",
    "SET_PRODUCT_TYPE",
    "CLEAR_INVALID_BARCODES",
  ]),
  value: z.string().trim().max(255).optional(),
});

export type BulkFixRequest = z.infer<typeof bulkFixRequestSchema>;

export interface BulkFixPreviewItem {
  productId: string;
  title: string;
  field: string;
  currentValue: string;
  proposedValue: string;
  willChange: boolean;
}

export async function previewBulkProductFix(
  shopId: string,
  request: BulkFixRequest,
): Promise<BulkFixPreviewItem[]> {
  const parsed = bulkFixRequestSchema.parse(request);

  const products = await prisma.product.findMany({
    where: {
      shopId,
      id: { in: parsed.productIds },
      deletedAt: null,
    },
    include: { variants: { orderBy: { position: "asc" } } },
  });

  return products.map((p) => {
    switch (parsed.operation) {
      case "SET_SEO_TITLE_FROM_TITLE": {
        const proposed = parsed.value
          ? `${p.title} - ${parsed.value}`.slice(0, 70)
          : p.title.slice(0, 70);
        return {
          productId: p.id,
          title: p.title,
          field: "seoTitle",
          currentValue: p.seoTitle,
          proposedValue: proposed,
          willChange: proposed !== p.seoTitle && proposed.length > 0,
        };
      }
      case "SET_SEO_DESCRIPTION_FROM_BODY": {
        const source = p.descriptionText.trim() || `${p.title}${p.vendor ? ` by ${p.vendor}` : ""}`;
        const proposed = source.slice(0, 155);
        return {
          productId: p.id,
          title: p.title,
          field: "seoDescription",
          currentValue: p.seoDescription,
          proposedValue: proposed,
          willChange: proposed !== p.seoDescription && proposed.length > 0,
        };
      }
      case "SET_VENDOR": {
        const proposed = parsed.value ?? "";
        return {
          productId: p.id,
          title: p.title,
          field: "vendor",
          currentValue: p.vendor,
          proposedValue: proposed,
          willChange: proposed.length > 0 && proposed !== p.vendor,
        };
      }
      case "SET_PRODUCT_TYPE": {
        const proposed = parsed.value ?? "";
        return {
          productId: p.id,
          title: p.title,
          field: "productType",
          currentValue: p.productType,
          proposedValue: proposed,
          willChange: proposed.length > 0 && proposed !== p.productType,
        };
      }
      case "CLEAR_INVALID_BARCODES": {
        const firstInvalid = p.variants.find((v) => v.barcode.trim() && !isValidGtin(v.barcode));
        return {
          productId: p.id,
          title: p.title,
          field: "barcode",
          currentValue: firstInvalid?.barcode ?? "",
          proposedValue: "",
          willChange: Boolean(firstInvalid),
        };
      }
    }
  });
}

export interface BulkFixItemResult {
  productId: string;
  title: string;
  status: "SUCCESS" | "FAILED" | "SKIPPED";
  message: string;
}

export async function executeBulkProductFix(
  shopId: string,
  request: BulkFixRequest,
  admin: AdminGraphqlClient,
) {
  const entitlements = await getShopPlanEntitlements(shopId);
  if (!entitlements.allowBulkFix) {
    throw new Error("Bulk editing requires a Pro or Business plan.");
  }

  const parsed = bulkFixRequestSchema.parse(request);
  const previews = await previewBulkProductFix(shopId, parsed);
  const actionable = previews.filter((item) => item.willChange);

  const bulkOp = await prisma.bulkOperation.create({
    data: {
      shopId,
      operationType: "BULK_FIX_MUTATION",
      status: "RUNNING",
      totalItems: previews.length,
      payloadSummary: parsed as unknown as Prisma.InputJsonValue,
    },
  });

  const results: BulkFixItemResult[] = [];
  let successCount = 0;
  let failureCount = 0;

  for (const item of previews) {
    if (!item.willChange) {
      results.push({
        productId: item.productId,
        title: item.title,
        status: "SKIPPED",
        message: "No change required.",
      });
      continue;
    }

    try {
      const editPayload: SingleProductEditInput = { productId: item.productId };
      if (item.field === "seoTitle") editPayload.seoTitle = item.proposedValue;
      else if (item.field === "seoDescription") editPayload.seoDescription = item.proposedValue;
      else if (item.field === "vendor") editPayload.vendor = item.proposedValue;
      else if (item.field === "productType") editPayload.productType = item.proposedValue;
      else if (item.field === "barcode") editPayload.barcode = "";

      await applySingleProductEdit(shopId, editPayload, admin, "BULK_FIX");
      successCount += 1;
      results.push({
        productId: item.productId,
        title: item.title,
        status: "SUCCESS",
        message: `Updated ${item.field}.`,
      });
    } catch (error) {
      failureCount += 1;
      results.push({
        productId: item.productId,
        title: item.title,
        status: "FAILED",
        message: error instanceof Error ? error.message : "Update failed.",
      });
    }
  }

  const finalStatus =
    failureCount === 0
      ? "COMPLETED"
      : successCount > 0 || actionable.length > failureCount
        ? "PARTIAL_FAILURE"
        : "FAILED";

  const updatedOp = await prisma.bulkOperation.update({
    where: { id: bulkOp.id },
    data: {
      status: finalStatus,
      successCount,
      failureCount,
      resultsJson: results as unknown as Prisma.InputJsonValue,
      completedAt: new Date(),
    },
  });

  return {
    bulkOperation: updatedOp,
    results,
  };
}

export async function retryFailedBulkOperation(
  shopId: string,
  bulkOperationId: string,
  admin: AdminGraphqlClient,
) {
  const existing = await prisma.bulkOperation.findFirst({
    where: { id: bulkOperationId, shopId, operationType: "BULK_FIX_MUTATION" },
  });

  if (!existing || !existing.payloadSummary || !existing.resultsJson) {
    throw new Error("Bulk operation not found or cannot be retried.");
  }

  const priorResults = existing.resultsJson as unknown as BulkFixItemResult[];
  const failedProductIds = priorResults
    .filter((item) => item.status === "FAILED")
    .map((item) => item.productId);

  if (failedProductIds.length === 0) {
    throw new Error("No failed items remain in this bulk operation.");
  }

  const payload = existing.payloadSummary as unknown as BulkFixRequest;
  return executeBulkProductFix(shopId, { ...payload, productIds: failedProductIds }, admin);
}
