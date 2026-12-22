import { describe, expect, it } from "vitest";
import {
  decryptToken,
  encryptToken,
  isEncryptedPayload,
  sha256Hex,
} from "../../app/services/security/crypto.server";

describe("crypto.server", () => {
  const keyHex = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

  it("encrypts and decrypts Shopify tokens with AES-256-GCM", () => {
    const raw = "shpat_live_example_token_12345";
    const encrypted = encryptToken(raw, keyHex);

    expect(encrypted).not.toBe(raw);
    expect(isEncryptedPayload(encrypted)).toBe(true);
    expect(decryptToken(encrypted, keyHex)).toBe(raw);
  });

  it("uses unique random IVs per encryption call and avoids double encryption", () => {
    const raw = "shpat_token";
    const enc1 = encryptToken(raw, keyHex);
    const enc2 = encryptToken(raw, keyHex);

    expect(enc1).not.toBe(enc2);
    expect(encryptToken(enc1, keyHex)).toBe(enc1);
  });

  it("passes through unencrypted legacy tokens safely during decrypt", () => {
    expect(decryptToken("legacy_plaintext_token", keyHex)).toBe("legacy_plaintext_token");
    expect(isEncryptedPayload("legacy_plaintext_token")).toBe(false);
  });

  it("rejects tampered ciphertext or wrong key", () => {
    const encrypted = encryptToken("shpat_secret", keyHex);
    const wrongKey = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";

    expect(() => decryptToken(encrypted, wrongKey)).toThrow();
    expect(() => decryptToken("enc:v1:bad:format", keyHex)).toThrow(/Malformed/);
  });

  it("computes deterministic sha256 hex digests", () => {
    expect(sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});
