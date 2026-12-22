import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { APP_CONFIG } from "../../app/config/app.config";

describe("FeedPilot Phase 1 configuration", () => {
  it("exposes valid design palette tokens and app identity", () => {
    expect(APP_CONFIG.name).toBe("FeedPilot");
    expect(APP_CONFIG.apiVersion).toBe("2026-10");
    expect(APP_CONFIG.palette.primary).toBe("#1B2A4A");
    expect(APP_CONFIG.palette.background).toBe("#F7F8FA");
    expect(APP_CONFIG.palette.success).toBe("#16A36A");
    expect(APP_CONFIG.palette.warning).toBe("#E9A23B");
    expect(APP_CONFIG.palette.error).toBe("#DC5252");
  });

  it("uses valid least-privilege Shopify scopes matching shopify.app.toml", () => {
    expect(APP_CONFIG.requiredScopes).not.toContain("read_shop");
    expect(APP_CONFIG.requiredScopes).toEqual([
      "read_products",
      "write_products",
      "read_legal_policies",
      "read_shipping",
    ]);

    const toml = fs.readFileSync(path.resolve(process.cwd(), "shopify.app.toml"), "utf8");
    expect(toml).toContain('api_version = "2026-10"');
    expect(toml).toContain(
      'scopes = "read_products,write_products,read_legal_policies,read_shipping"',
    );
  });
});
