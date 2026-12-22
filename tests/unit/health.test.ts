import { describe, expect, it } from "vitest";
import { loader } from "../../app/routes/health";

describe("health route", () => {
  it("returns 200 OK with non-cacheable JSON metadata", async () => {
    const response = await loader();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");

    const body = (await response.json()) as {
      status: string;
      app: string;
      apiVersion: string;
      timestamp: string;
    };

    expect(body.status).toBe("ok");
    expect(body.app).toBe("FeedPilot");
    expect(body.apiVersion).toBe("2026-10");
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
  });
});
