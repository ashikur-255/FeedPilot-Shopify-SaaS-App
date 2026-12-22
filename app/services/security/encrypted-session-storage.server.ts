import { Session } from "@shopify/shopify-api";
import type { PrismaClient } from "@prisma/client";
import {
  PrismaSessionStorage,
  type PrismaSessionStorageInterface,
} from "@shopify/shopify-app-session-storage-prisma";
import { decryptToken, encryptToken } from "./crypto.server";

function cloneSessionWithEncryptedTokens(session: Session): Session {
  const clone = new Session(session.toObject());
  if (clone.accessToken) {
    clone.accessToken = encryptToken(clone.accessToken);
  }
  if (clone.refreshToken) {
    clone.refreshToken = encryptToken(clone.refreshToken);
  }
  return clone;
}

function decryptSessionTokens(session: Session): Session {
  if (session.accessToken) {
    session.accessToken = decryptToken(session.accessToken);
  }
  if (session.refreshToken) {
    session.refreshToken = decryptToken(session.refreshToken);
  }
  return session;
}

/**
 * Wraps PrismaSessionStorage so Shopify offline/online tokens are encrypted at rest via AES-256-GCM.
 */
export class EncryptedPrismaSessionStorage<
  T extends PrismaClient,
> implements PrismaSessionStorageInterface {
  private readonly inner: PrismaSessionStorage<T>;

  constructor(prisma: T) {
    this.inner = new PrismaSessionStorage(prisma);
  }

  async storeSession(session: Session): Promise<boolean> {
    return this.inner.storeSession(cloneSessionWithEncryptedTokens(session));
  }

  async loadSession(id: string): Promise<Session | undefined> {
    const session = await this.inner.loadSession(id);
    return session ? decryptSessionTokens(session) : undefined;
  }

  async deleteSession(id: string): Promise<boolean> {
    return this.inner.deleteSession(id);
  }

  async deleteSessions(ids: string[]): Promise<boolean> {
    return this.inner.deleteSessions(ids);
  }

  async findSessionsByShop(shop: string): Promise<Session[]> {
    const sessions = await this.inner.findSessionsByShop(shop);
    return sessions.map(decryptSessionTokens);
  }

  async isReady(): Promise<boolean> {
    return this.inner.isReady();
  }
}
