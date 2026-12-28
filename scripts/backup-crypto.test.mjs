import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { decryptBackup, encryptBackup, generateBackupKey } from "../lib/backup-crypto.mjs";

if (!globalThis.crypto) globalThis.crypto = webcrypto;

test("backup encryption round-trips with AES-256-GCM", async () => {
  const key = generateBackupKey();
  assert.equal(Buffer.from(key.replace(/-/g, "+").replace(/_/g, "/"), "base64").length, 32);
  const original = JSON.stringify({ snapshot: "test", inventory: [{ sku: "000123", units: 4 }] });
  const encrypted = await encryptBackup(original, key);
  assert.match(encrypted, /^WMSBK1\./);
  assert.notEqual(encrypted, original);
  assert.equal(await decryptBackup(encrypted, key), original);
});

test("backup encryption rejects wrong keys and tampered ciphertext", async () => {
  const key = generateBackupKey();
  const wrongKey = generateBackupKey();
  const encrypted = await encryptBackup("private payload", key);
  await assert.rejects(() => decryptBackup(encrypted, wrongKey), /clave incorrecta|alterado/);
  const parts = encrypted.split(".");
  parts[2] = parts[2].slice(0, -1) + (parts[2].endsWith("A") ? "B" : "A");
  await assert.rejects(() => decryptBackup(parts.join("."), key));
});

test("backup encryption validates key length and envelope version", async () => {
  await assert.rejects(() => encryptBackup("data", "c2hvcnQ"), /32 bytes/);
  await assert.rejects(() => decryptBackup("WMSBK0.a.b", generateBackupKey()), /no compatible/);
});
