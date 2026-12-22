import type { Prisma, Shop } from "@prisma/client";
import prisma from "../db.server";

export async function ensureShopInitialized(shopDomain: string): Promise<Shop> {
  return prisma.$transaction(async (tx) => {
    const shop = await tx.shop.upsert({
      where: { shopDomain },
      update: {
        uninstalledAt: null,
        redactedAt: null,
      },
      create: {
        shopDomain,
      },
    });

    await tx.appSetting.upsert({
      where: { shopId: shop.id },
      update: {},
      create: {
        shopId: shop.id,
      },
    });

    const activeSub = await tx.subscription.findFirst({
      where: { shopId: shop.id, status: "ACTIVE" },
    });

    if (!activeSub) {
      await tx.subscription.create({
        data: {
          shopId: shop.id,
          planTier: "FREE",
          status: "ACTIVE",
          testMode: true,
          productLimit: 50,
        },
      });
    }

    return shop;
  });
}

export async function getShopByDomain(shopDomain: string) {
  return prisma.shop.findUnique({
    where: { shopDomain },
    include: {
      appSetting: true,
      subscriptions: {
        where: { status: "ACTIVE" },
        orderBy: { updatedAt: "desc" },
        take: 1,
      },
    },
  });
}

export async function updateShopMetadata(
  shopId: string,
  data: {
    name?: string | null;
    email?: string | null;
    currencyCode?: string;
    presentmentCurrencies?: string[];
    primaryDomain?: string | null;
    storeHealthJson?: Prisma.InputJsonValue;
    lastSyncedAt?: Date;
  },
) {
  return prisma.shop.update({
    where: { id: shopId },
    data,
  });
}

export async function markShopUninstalled(shopDomain: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.session.deleteMany({ where: { shop: shopDomain } });

    const shop = await tx.shop.findUnique({ where: { shopDomain } });
    if (!shop) return;

    await tx.shop.update({
      where: { id: shop.id },
      data: { uninstalledAt: new Date() },
    });

    await tx.subscription.updateMany({
      where: { shopId: shop.id, status: "ACTIVE" },
      data: { status: "CANCELLED" },
    });
  });
}

/**
 * Executes GDPR shop/redact cleanup across all tenant-owned records.
 */
export async function redactShopData(shopDomain: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    await tx.session.deleteMany({ where: { shop: shopDomain } });

    const shop = await tx.shop.findUnique({ where: { shopDomain } });
    if (!shop) {
      return false;
    }

    // Cascade deletes all Products, Variants, Images, Audits, Issues, History, BulkOperations, Notifications, Subscriptions, AppSetting
    await tx.shop.delete({ where: { id: shop.id } });
    return true;
  });
}
