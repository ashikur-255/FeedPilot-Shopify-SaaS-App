import { describe, expect, it } from "vitest";
import { classifyGtinFormat, isValidGtin, normalizeGtin } from "../../app/services/audit/gs1";

describe("GS1 GTIN validator", () => {
  it("validates official UPC-12, EAN-13, GTIN-8, and ITF-14 check digits", () => {
    expect(isValidGtin("012345678905")).toBe(true); // UPC-12
    expect(classifyGtinFormat("012345678905")).toBe("UPC (GTIN-12)");

    expect(isValidGtin("4006381333931")).toBe(true); // EAN-13
    expect(classifyGtinFormat("4006381333931")).toBe("EAN (GTIN-13)");

    expect(isValidGtin("96385074")).toBe(true); // GTIN-8
    expect(classifyGtinFormat("96385074")).toBe("GTIN-8");

    expect(isValidGtin("10012345678902")).toBe(true); // ITF-14
    expect(classifyGtinFormat("10012345678902")).toBe("ITF-14 (GTIN-14)");
  });

  it("normalizes hyphens and spaces before validating", () => {
    expect(normalizeGtin("978-0-306-40615-7")).toBe("9780306406157");
    expect(isValidGtin("978-0-306-40615-7")).toBe(true);
  });

  it("rejects wrong check digits, wrong lengths, non-digits, and all-zero placeholders", () => {
    expect(isValidGtin("012345678900")).toBe(false);
    expect(isValidGtin("4006381333932")).toBe(false);
    expect(isValidGtin("12345")).toBe(false);
    expect(isValidGtin("000000000000")).toBe(false);
    expect(isValidGtin("ABC123456789")).toBe(false);
  });
});
