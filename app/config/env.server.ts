import { z } from "zod";
import { APP_CONFIG } from "./app.config";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  SHOPIFY_API_KEY: z.string().default(""),
  SHOPIFY_API_SECRET: z.string().default(""),
  SHOPIFY_APP_URL: z.string().default(""),
  SCOPES: z.string().optional(),
  SHOP_CUSTOM_DOMAIN: z.string().optional(),
  DATABASE_URL: z.string().optional(),
  ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, "ENCRYPTION_KEY must be 64 hex characters (32 bytes)")
    .optional()
    .or(z.literal("")),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
});

export type AppEnv = z.infer<typeof envSchema>;

/**
 * Parses a comma-separated scope string into trimmed, deduplicated scope names,
 * falling back to FeedPilot's default least-privilege scopes when empty.
 */
export function parseScopes(rawScopes?: string): string[] {
  if (!rawScopes || rawScopes.trim().length === 0) {
    return [...APP_CONFIG.requiredScopes];
  }

  const normalized = rawScopes
    .split(",")
    .map((scope) => scope.trim())
    .filter((scope) => scope.length > 0);

  return normalized.length > 0 ? Array.from(new Set(normalized)) : [...APP_CONFIG.requiredScopes];
}

/**
 * Validates environment variables with Zod without leaking raw secret values in errors.
 */
export function parseEnv(rawEnv: Record<string, string | undefined> = process.env): AppEnv {
  const result = envSchema.safeParse(rawEnv);
  if (!result.success) {
    const issueSummary = result.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${issueSummary}`);
  }
  return result.data;
}

export function getEnv(): AppEnv {
  return parseEnv(process.env);
}

/**
 * Enforces required Shopify and security credentials in production runtime
 * so the server never boots with empty API secrets.
 */
export function validateProductionEnv(
  rawEnv: Record<string, string | undefined> = process.env,
): AppEnv {
  const env = parseEnv(rawEnv);
  if (env.NODE_ENV === "production") {
    const missing: string[] = [];
    if (!env.SHOPIFY_API_KEY) missing.push("SHOPIFY_API_KEY");
    if (!env.SHOPIFY_API_SECRET) missing.push("SHOPIFY_API_SECRET");
    if (!env.SHOPIFY_APP_URL) missing.push("SHOPIFY_APP_URL");
    if (!env.DATABASE_URL) missing.push("DATABASE_URL");
    if (!env.ENCRYPTION_KEY) missing.push("ENCRYPTION_KEY");
    if (missing.length > 0) {
      throw new Error(`Missing required production environment variables: ${missing.join(", ")}`);
    }
  }
  return env;
}
