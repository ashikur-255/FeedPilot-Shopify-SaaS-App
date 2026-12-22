export type GtinFormat = "GTIN-8" | "UPC (GTIN-12)" | "EAN (GTIN-13)" | "ITF-14 (GTIN-14)";

const VALID_GTIN_LENGTHS = new Set([8, 12, 13, 14]);

/**
 * Normalizes barcode strings by removing spaces/hyphens commonly formatted on packaging.
 */
export function normalizeGtin(raw: string): string {
  return raw.replace(/[\s-]+/g, "").trim();
}

export function classifyGtinFormat(raw: string): GtinFormat | null {
  const digits = normalizeGtin(raw);
  if (!/^\d+$/.test(digits)) return null;

  switch (digits.length) {
    case 8:
      return "GTIN-8";
    case 12:
      return "UPC (GTIN-12)";
    case 13:
      return "EAN (GTIN-13)";
    case 14:
      return "ITF-14 (GTIN-14)";
    default:
      return null;
  }
}

/**
 * Validates a GTIN using the official GS1 Modulo-10 check-digit algorithm.
 * Supports GTIN-8, GTIN-12 (UPC), GTIN-13 (EAN/ISBN-13), and GTIN-14 (ITF-14).
 */
export function isValidGtin(raw: string): boolean {
  const digits = normalizeGtin(raw);
  if (!/^\d+$/.test(digits) || !VALID_GTIN_LENGTHS.has(digits.length)) {
    return false;
  }

  // Reject all-zero placeholders
  if (/^0+$/.test(digits)) {
    return false;
  }

  const body = digits.slice(0, -1);
  const expectedCheckDigit = Number(digits[digits.length - 1]);

  let weightedSum = 0;
  // GS1 weights alternate 3 and 1 starting from the rightmost digit of the payload (before check digit)
  for (let i = body.length - 1, pos = 0; i >= 0; i--, pos++) {
    const digit = Number(body[i]);
    weightedSum += pos % 2 === 0 ? digit * 3 : digit;
  }

  const computedCheckDigit = (10 - (weightedSum % 10)) % 10;
  return computedCheckDigit === expectedCheckDigit;
}
