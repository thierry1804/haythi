import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

import { getSessionSecret } from "./auth.js";

/** Réglages secrets saisis dans le back-office : chiffrés au repos (AES-256-GCM). */
export const TRANSLATE_KEY = "anthropic_api_key";

// Clés Anthropic : « sk-ant-… », caractères URL-safe.
export const API_KEY_PATTERN = /^sk-ant-[A-Za-z0-9_-]{20,300}$/;

function key() {
  return Buffer.from(hkdfSync("sha256", getSessionSecret(), "haythi-settings", "v1", 32));
}

function seal(name, plain) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(name));
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}

function open(name, sealed) {
  const raw = Buffer.from(sealed, "base64");
  const decipher = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
  decipher.setAAD(Buffer.from(name));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}

export function setSecret(db, name, value) {
  db.prepare(
    "INSERT INTO settings (name, value, updated_at) VALUES (?, ?, ?) " +
      "ON CONFLICT(name) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
  ).run(name, seal(name, value), new Date().toISOString());
}

/** Valeur en clair, ou "" si absente ou illisible (secret de session changé). */
export function getSecret(db, name) {
  const row = db.prepare("SELECT value FROM settings WHERE name = ?").get(name);
  if (!row) return "";
  try {
    return open(name, row.value);
  } catch {
    return "";
  }
}

export function deleteSecret(db, name) {
  return db.prepare("DELETE FROM settings WHERE name = ?").run(name).changes > 0;
}

export function secretInfo(db, name) {
  const row = db.prepare("SELECT updated_at FROM settings WHERE name = ?").get(name);
  return row ? { updatedAt: row.updated_at } : null;
}
