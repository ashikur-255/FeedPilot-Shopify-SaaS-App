import "@shopify/shopify-app-react-router/adapters/node";
import { ApiVersion, AppDistribution, shopifyApp } from "@shopify/shopify-app-react-router/server";
import prisma from "./db.server";
import { parseScopes, validateProductionEnv } from "./config/env.server";
import { EncryptedPrismaSessionStorage } from "./services/security/encrypted-session-storage.server";
import { ensureShopInitialized } from "./repositories/shop.repository.server";

const runtimeEnv = validateProductionEnv(process.env);

const shopify = shopifyApp({
  apiKey: runtimeEnv.SHOPIFY_API_KEY,
  apiSecretKey: runtimeEnv.SHOPIFY_API_SECRET,
  apiVersion: ApiVersion.October26,
  scopes: parseScopes(runtimeEnv.SCOPES),
  appUrl: runtimeEnv.SHOPIFY_APP_URL,
  authPathPrefix: "/auth",
  sessionStorage: new EncryptedPrismaSessionStorage(prisma),
  distribution: AppDistribution.AppStore,
  future: {
    expiringOfflineAccessTokens: true,
  },
  hooks: {
    afterAuth: async ({ session }) => {
      await ensureShopInitialized(session.shop);
    },
  },
  ...(process.env.SHOP_CUSTOM_DOMAIN
    ? { customShopDomains: [process.env.SHOP_CUSTOM_DOMAIN] }
    : {}),
});

export default shopify;
export const apiVersion = ApiVersion.October26;
export const addDocumentResponseHeaders = shopify.addDocumentResponseHeaders;
export const authenticate = shopify.authenticate;
export const unauthenticated = shopify.unauthenticated;
export const login = shopify.login;
export const registerWebhooks = shopify.registerWebhooks;
export const sessionStorage = shopify.sessionStorage;
