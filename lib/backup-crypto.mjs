const PREFIX = "WMSBK1";
const KEY_BYTES = 32;
const NONCE_BYTES = 12;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function cryptoApi() {
  if (!globalThis.crypto?.subtle) throw new Error("Web Crypto API no disponible");
  return globalThis.crypto;
}
function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function fromBase64Url(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error("Codificación base64url inválida");
  }
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}
function decodeKey(key) {
  const raw = fromBase64Url(key);
  if (raw.byteLength !== KEY_BYTES) throw new Error("La clave debe contener exactamente 32 bytes");
  return raw;
}

export function generateBackupKey() {
  return toBase64Url(cryptoApi().getRandomValues(new Uint8Array(KEY_BYTES)));
}

export async function encryptBackup(plaintext, key) {
  if (typeof plaintext !== "string" || plaintext.length === 0) {
    throw new Error("El respaldo está vacío o no es texto");
  }
  const crypto = cryptoApi();
  const rawKey = decodeKey(key);
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const importedKey = await crypto.subtle.importKey("raw", rawKey, "AES-GCM", false, ["encrypt"]);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, tagLength: 128 },
    importedKey,
    encoder.encode(plaintext),
  );
  return [PREFIX, toBase64Url(nonce), toBase64Url(new Uint8Array(ciphertext))].join(".");
}

export async function decryptBackup(envelope, key) {
  if (typeof envelope !== "string") throw new Error("Formato de respaldo inválido");
  const parts = envelope.split(".");
  if (parts.length !== 3 || parts[0] !== PREFIX) throw new Error("Versión de respaldo no compatible");
  const nonce = fromBase64Url(parts[1]);
  const ciphertext = fromBase64Url(parts[2]);
  if (nonce.byteLength !== NONCE_BYTES || ciphertext.byteLength < 16) {
    throw new Error("Respaldo cifrado incompleto");
  }
  const crypto = cryptoApi();
  const rawKey = decodeKey(key);
  const importedKey = await crypto.subtle.importKey("raw", rawKey, "AES-GCM", false, ["decrypt"]);
  try {
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: nonce, tagLength: 128 },
      importedKey,
      ciphertext,
    );
    return decoder.decode(plaintext);
  } catch {
    throw new Error("No se pudo descifrar: clave incorrecta o archivo alterado");
  }
}
