import { expect, test } from "@playwright/test";

test.describe("FeedPilot public entry and healthcheck", () => {
  test("renders FeedPilot landing page and health endpoint cleanly", async ({ page, request }) => {
    const healthResponse = await request.get("/health");
    expect(healthResponse.status()).toBe(200);
    const body = (await healthResponse.json()) as { status: string; app: string };
    expect(body.status).toBe("ok");
    expect(body.app).toBe("FeedPilot");

    await page.goto("/");
    await expect(page.getByRole("heading", { name: /Optimize Your Product Data/i })).toBeVisible();
    await expect(page.getByLabel("Shopify store domain")).toBeVisible();
  });
});
