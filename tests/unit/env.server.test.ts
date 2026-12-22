import { describe, expect, it } from "vitest";
import { APP_CONFIG } from "../../app/config/app.config";
import { parseEnv, parseScopes, validateProductionEnv } from "../../app/config/env.server";

describe("env.server", () => {
  describe("parseScopes", () => {
    it("falls back to requiredScopes when SCOPES is undefined or blank", () => {
      expect(parseScopes(undefined)).toEqual([...APP_CONFIG.requiredScopes]);
      expect(parseScopes("   ")).toEqual([...APP_CONFIG.requiredScopes]);
    });

    it("trims whitespace and deduplicates scopes", () => {
      expect(parseScopes(" read_products , write_products, read_products ")).toEqual([
        "read_products",
        "write_products",
      ]);
    });
  });

  describe("parseEnv", () => {
    it("provides safe defaults for optional environment variables", () => {
      const parsed = parseEnv({});
      expect(parsed.NODE_ENV).toBe("development");
      expect(parsed.PORT).toBe(3000);
      expect(parsed.LOG_LEVEL).toBe("info");
    });

    it("accepts a valid 64-character hex ENCRYPTION_KEY", () => {
      const validKey = "a".repeat(64);
      const parsed = parseEnv({ ENCRYPTION_KEY: validKey, PORT: "8080" });
      expect(parsed.ENCRYPTION_KEY).toBe(validKey);
      expect(parsed.PORT).toBe(8080);
    });

    it("rejects malformed ENCRYPTION_KEY or invalid PORT", () => {
      expect(() => parseEnv({ ENCRYPTION_KEY: "too-short" })).toThrow(
        /Invalid environment configuration/,
      );
      expect(() => parseEnv({ PORT: "99999" })).toThrow(/Invalid environment configuration/);
    });
  });

  describe("validateProductionEnv", () => {
    it("throws when required secrets are missing in production", () => {
      expect(() => validateProductionEnv({ NODE_ENV: "production" })).toThrow(
        /Missing required production environment variables/,
      );
    });

    it("succeeds when all production secrets are provided", () => {
      const env = validateProductionEnv({
        NODE_ENV: "production",
        SHOPIFY_API_KEY: "test_key",
        SHOPIFY_API_SECRET: "test_secret",
        SHOPIFY_APP_URL: "https://feedpilot.example.com",
        DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/feedpilot",
        ENCRYPTION_KEY: "b".repeat(64),
      });
      expect(env.NODE_ENV).toBe("production");
      expect(env.SHOPIFY_API_KEY).toBe("test_key");
    });
  });
});
