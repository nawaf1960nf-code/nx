/**
 * تشفير البيانات الخاصة على الجهاز (سجل الدورة وقياسات الجسم) قبل أن تغادره.
 *
 * - مفتاح بيانات عشوائي AES-GCM 256 يُولَّد على الجهاز.
 * - يُلف بمفتاح مشتق من عبارة سر المستخدم (PBKDF2-SHA256، 600 ألف دورة، ملح عشوائي) ويُرفع ملفوفًا فقط.
 * - عبارة السر والمفتاح المفكوك لا يغادران الجهاز. من يملك القاعدة يرى نصًا مشفَّرًا ومفتاحًا ملفوفًا لا يُفك بلا العبارة.
 * - النتيجة الصريحة: من ينسى العبارة لا يسترجع هذه البيانات من السيرفر. لا باب خلفي.
 *
 * دوال صافية فوق WebCrypto (تعمل في المتصفح وفي Node للاختبار).
 */

export const KDF_NAME = "PBKDF2-SHA256";
export const KDF_ITERATIONS = 600_000;
export const MIN_PASSPHRASE_LENGTH = 8;

export interface WrappedKey {
  version: 1;
  kdf: typeof KDF_NAME;
  iterations: number;
  /** base64url */
  salt: string;
  /** base64url: iv(12) ‖ ciphertext+tag(48) */
  wrappedKey: string;
}

export class WrongPassphraseError extends Error {
  constructor() {
    super("wrong passphrase");
    this.name = "WrongPassphraseError";
  }
}

export class DecryptError extends Error {
  constructor() {
    super("cannot decrypt");
    this.name = "DecryptError";
  }
}

export function toB64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64Url(text: string): Uint8Array<ArrayBuffer> {
  const bin = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function random(n: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(new ArrayBuffer(n)));
}

const utf8 = (text: string): Uint8Array<ArrayBuffer> => {
  const src = new TextEncoder().encode(text);
  const out = new Uint8Array(new ArrayBuffer(src.length));
  out.set(src);
  return out;
};

async function kek(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  // NFKC: نفس العبارة من لوحتي مفاتيح مختلفتين تعطي نفس المفتاح.
  const material = await crypto.subtle.importKey("raw", utf8(passphrase.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

const importDataKey = (raw: Uint8Array<ArrayBuffer>): Promise<CryptoKey> =>
  // غير قابل للتصدير: يُخزَّن على الجهاز ككائن مفتاح لا تُقرأ بايتاته من جافاسكربت.
  crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);

async function wrapRaw(raw: Uint8Array<ArrayBuffer>, passphrase: string, iterations: number): Promise<WrappedKey> {
  const salt = random(16);
  const iv = random(12);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await kek(passphrase, salt, iterations), raw));
  const joined = new Uint8Array(iv.length + sealed.length);
  joined.set(iv);
  joined.set(sealed, iv.length);
  return { version: 1, kdf: KDF_NAME, iterations, salt: toB64Url(salt), wrappedKey: toB64Url(joined) };
}

async function unwrapRaw(bundle: WrappedKey, passphrase: string): Promise<Uint8Array<ArrayBuffer>> {
  const joined = fromB64Url(bundle.wrappedKey);
  try {
    const key = await kek(passphrase, fromB64Url(bundle.salt), bundle.iterations);
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: joined.slice(0, 12) }, key, joined.slice(12)));
  } catch {
    throw new WrongPassphraseError();
  }
}

/** مفتاح بيانات جديد + نسخته الملفوفة بعبارة السر. */
export async function createVaultKey(passphrase: string, iterations = KDF_ITERATIONS): Promise<{ key: CryptoKey; wrapped: WrappedKey }> {
  const raw = random(32);
  try {
    return { key: await importDataKey(raw), wrapped: await wrapRaw(raw, passphrase, iterations) };
  } finally {
    raw.fill(0);
  }
}

/** يفك المفتاح بعبارة السر. عبارة خاطئة → WrongPassphraseError. */
export async function unlockVaultKey(bundle: WrappedKey, passphrase: string): Promise<CryptoKey> {
  const raw = await unwrapRaw(bundle, passphrase);
  try {
    return await importDataKey(raw);
  } finally {
    raw.fill(0);
  }
}

/** تغيير عبارة السر: نفس مفتاح البيانات بلفّة جديدة (لا يُعاد تشفير أي سجل). */
export async function rewrapVaultKey(bundle: WrappedKey, current: string, next: string, iterations = KDF_ITERATIONS): Promise<WrappedKey> {
  const raw = await unwrapRaw(bundle, current);
  try {
    return await wrapRaw(raw, next, iterations);
  } finally {
    raw.fill(0);
  }
}

/**
 * يشفّر قيمة JSON. `context` (الجدول + معرّف السجل) يدخل في التحقق: نص مشفَّر منقول إلى سجل آخر لا يُفك.
 * الصيغة: v1.<iv>.<ciphertext+tag> (base64url).
 */
export async function encryptJson(key: CryptoKey, value: unknown, context: string): Promise<string> {
  const iv = random(12);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: utf8(context) }, key, utf8(JSON.stringify(value))));
  return `v1.${toB64Url(iv)}.${toB64Url(sealed)}`;
}

export async function decryptJson(key: CryptoKey, sealed: string, context: string): Promise<unknown> {
  const parts = sealed.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") throw new DecryptError();
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64Url(parts[1]), additionalData: utf8(context) }, key, fromB64Url(parts[2]));
    return JSON.parse(new TextDecoder().decode(plain)) as unknown;
  } catch {
    throw new DecryptError();
  }
}
