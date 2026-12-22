import { describe, expect, it } from "vitest";
import { LoginErrorType } from "@shopify/shopify-app-react-router/server";
import { loginErrorMessage } from "../../app/routes/auth.login/error.server";
import { normalizeShopInput, shouldRedirectToEmbeddedApp } from "../../app/routes/_index/route";

describe("loginErrorMessage", () => {
  it("maps MissingShop to user-friendly validation message", () => {
    expect(loginErrorMessage({ shop: LoginErrorType.MissingShop })).toEqual({
      shop: "Please enter your shop domain to log in",
    });
  });

  it("maps InvalidShop to user-friendly validation message", () => {
    expect(loginErrorMessage({ shop: LoginErrorType.InvalidShop })).toEqual({
      shop: "Please enter a valid shop domain to log in",
    });
  });

  it("returns empty object when no login errors exist", () => {
    expect(loginErrorMessage({})).toEqual({});
  });
});

describe("embedded entry routing", () => {
  it("redirects Shopify Admin embedded requests to /app", () => {
    expect(
      shouldRedirectToEmbeddedApp(
        new Request("https://app.example.com/?shop=demo.myshopify.com&embedded=1"),
      ),
    ).toBe(true);
    expect(shouldRedirectToEmbeddedApp(new Request("https://app.example.com/?host=abc123"))).toBe(
      true,
    );
    expect(
      shouldRedirectToEmbeddedApp(
        new Request("https://app.example.com/", {
          headers: {
            "sec-fetch-dest": "iframe",
            referer: "https://admin.shopify.com/store/demo/apps/feedpilot",
          },
        }),
      ),
    ).toBe(true);
    expect(
      shouldRedirectToEmbeddedApp(
        new Request("https://app.example.com/", {
          headers: { "sec-fetch-dest": "document" },
        }),
      ),
    ).toBe(false);
  });

  it("normalizes store domain input before submitting login", () => {
    expect(normalizeShopInput("  https://My-Store.myshopify.com/admin  ")).toBe(
      "my-store.myshopify.com",
    );
    expect(normalizeShopInput("my-store")).toBe("my-store.myshopify.com");
    expect(normalizeShopInput("   ")).toBe("");
  });
});
