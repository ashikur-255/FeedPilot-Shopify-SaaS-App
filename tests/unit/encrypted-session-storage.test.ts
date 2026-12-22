import { Session } from "@shopify/shopify-api";
import { describe, expect, it } from "vitest";
import { isEncryptedPayload } from "../../app/services/security/crypto.server";
import { EncryptedPrismaSessionStorage } from "../../app/services/security/encrypted-session-storage.server";

describe("EncryptedPrismaSessionStorage", () => {
  it("encrypts accessToken and refreshToken on store and decrypts on load", async () => {
    const rows = new Map<string, Record<string, unknown>>();
    const fakePrisma = {
      session: {
        count: async () => rows.size,
        upsert: async ({
          where,
          create,
          update,
        }: {
          where: { id: string };
          create: Record<string, unknown>;
          update: Record<string, unknown>;
        }) => {
          const existing = rows.get(where.id);
          const next = existing ? { ...existing, ...update } : { ...create };
          rows.set(where.id, next);
          return next;
        },
        findUnique: async ({ where }: { where: { id: string } }) => rows.get(where.id) ?? null,
        findMany: async ({ where }: { where: { shop: string } }) =>
          Array.from(rows.values()).filter((row) => row.shop === where.shop),
        delete: async ({ where }: { where: { id: string } }) => {
          const row = rows.get(where.id);
          rows.delete(where.id);
          return row;
        },
        deleteMany: async ({ where }: { where: { id: { in: string[] } } }) => {
          where.id.in.forEach((id) => rows.delete(id));
          return { count: where.id.in.length };
        },
      },
    };

    const storage = new EncryptedPrismaSessionStorage(fakePrisma as never);

    const session = new Session({
      id: "offline_demo.myshopify.com",
      shop: "demo.myshopify.com",
      state: "state-123",
      isOnline: false,
      accessToken: "shpat_super_secret",
      refreshToken: "shprt_refresh_secret",
      scope: "read_products,write_products",
    });

    await storage.storeSession(session);

    const persisted = rows.get("offline_demo.myshopify.com");
    expect(persisted).toBeDefined();
    expect(persisted?.accessToken).not.toBe("shpat_super_secret");
    expect(isEncryptedPayload(String(persisted?.accessToken))).toBe(true);
    expect(isEncryptedPayload(String(persisted?.refreshToken))).toBe(true);

    const loaded = await storage.loadSession("offline_demo.myshopify.com");
    expect(loaded?.accessToken).toBe("shpat_super_secret");
    expect(loaded?.refreshToken).toBe("shprt_refresh_secret");

    const byShop = await storage.findSessionsByShop("demo.myshopify.com");
    expect(byShop).toHaveLength(1);
    expect(byShop[0]?.accessToken).toBe("shpat_super_secret");
  });
});
