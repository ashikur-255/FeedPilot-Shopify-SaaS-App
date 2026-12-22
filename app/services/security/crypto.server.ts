import crypto from "node:crypto";

const ENCRYPTED_PREFIX = "enc:v1:";
const IV_BYTES = 12;
let warnedDevKey = false;

/**
 * Resolves a 32-byte AES-256-GCM encryption key.
 * Production requires a 64-character hex ENCRYPTION_KEY; dev/test falls back to a deterministic local key.
 */
function resolveKeyBytes(rawHexKey?: string): Buffer {
  const configured = rawHexKey ?? process.env.ENCRYPTION_KEY;
  if (configured && /^[0-9a-fA-F]{64}$/.test(configured)) {
    return Buffer.from(configured, "hex");
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "ENCRYPTION_KEY must be configured as a 64-character hex string in production.",
    );
  }

  if (!warnedDevKey && process.env.NODE_ENV !== "test") {
    warnedDevKey = true;
    console.warn("[security] ENCRYPTION_KEY is not set; using ephemeral development fallback key.");
  }

  const seed = process.env.SHOPIFY_API_SECRET || "feedpilot-local-development-key";
  return crypto.createHash("sha256").update(seed).digest();
}

export function isEncryptedPayload(value: string | null | undefined): boolean {
  return typeof value === "string" && value.startsWith(ENCRYPTED_PREFIX);
}

/**
 * Encrypts sensitive Shopify tokens using AES-256-GCM with random 96-bit IVs.
 */
export function encryptToken(plaintext: string, rawHexKey?: string): string {
  if (!plaintext) return plaintext;
  if (isEncryptedPayload(plaintext)) return plaintext;

  const key = resolveKeyBytes(rawHexKey);
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${ENCRYPTED_PREFIX}${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

/**
 * Decrypts AES-256-GCM encrypted tokens; returns legacy unencrypted values as-is so migrations stay safe.
 */
export function decryptToken(payload: string, rawHexKey?: string): string {
  if (!payload || !isEncryptedPayload(payload)) return payload;

  const rawBody = payload.slice(ENCRYPTED_PREFIX.length);
  const parts = rawBody.split(":");
  if (parts.length !== 3) {
    throw new Error("Malformed encrypted token payload.");
  }

  const [ivHex, tagHex, cipherHex] = parts;
  const key = resolveKeyBytes(rawHexKey);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));

  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(cipherHex, "hex")),
    decipher.final(),
  ]);

  return decrypted.toString("utf8");
}

export function sha256Hex(input: string): string {
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
}
