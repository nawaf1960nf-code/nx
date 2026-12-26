import type { DeviceKeyStore } from "./device-key";
import { createVaultKey, KDF_ITERATIONS, MIN_PASSPHRASE_LENGTH, rewrapVaultKey, unlockVaultKey, type WrappedKey } from "./vault";

/**
 * حالة تشفير البيانات الخاصة لحساب واحد على هذا الجهاز (منطق بلا رياكت ولا سوبابيس مباشر، ليُختبر).
 *
 * none     = لم تُضبط عبارة سر لهذا الحساب بعد.
 * locked   = مضبوطة، لكن لم تُدخل على هذا الجهاز (أو تغيّرت من جهاز آخر).
 * unlocked = المفتاح جاهز على هذا الجهاز.
 * unknown  = تعذّر سؤال السيرفر ولا مفتاح محفوظ هنا (بدون نت): تُحجز السجلات الخاصة إلى أن يُعرف.
 */
export type VaultStatus = "unknown" | "none" | "locked" | "unlocked";

/** صف public.user_keys. */
export interface KeyRow {
  kdf: string;
  iterations: number;
  salt: string;
  wrapped_key: string;
}

/** الوصول لصف المستخدم نفسه في public.user_keys (صلاحيات الصف تمنع غيره). */
export interface KeyRowStore {
  read(): Promise<KeyRow | null>;
  insert(row: KeyRow): Promise<void>;
  update(row: KeyRow): Promise<void>;
}

export class VaultError extends Error {
  constructor(readonly code: "too_short" | "exists" | "missing" | "wrong_passphrase" | "network") {
    super(code);
    this.name = "VaultError";
  }
}

const toRow = (w: WrappedKey): KeyRow => ({ kdf: w.kdf, iterations: w.iterations, salt: w.salt, wrapped_key: w.wrappedKey });

function toBundle(row: KeyRow): WrappedKey {
  if (row.kdf !== "PBKDF2-SHA256") throw new VaultError("missing");
  return { version: 1, kdf: "PBKDF2-SHA256", iterations: row.iterations, salt: row.salt, wrappedKey: row.wrapped_key };
}

export class VaultClient {
  private state: VaultStatus = "unknown";
  private key: CryptoKey | null = null;

  constructor(
    private readonly userId: string,
    private readonly rows: KeyRowStore,
    private readonly device: DeviceKeyStore,
    private readonly iterations = KDF_ITERATIONS,
  ) {}

  get status(): VaultStatus {
    return this.state;
  }

  /** ما يُعطى لطبقة التشفير: المفتاح أو null. */
  getKey = async (): Promise<CryptoKey | null> => this.key;

  /** يسأل السيرفر ويطابق مفتاح الجهاز. آمن للتكرار. */
  async refresh(): Promise<VaultStatus> {
    const saved = await this.device.load(this.userId);
    let row: KeyRow | null;
    try {
      row = await this.rows.read();
    } catch {
      // بدون نت: نثق بمفتاح الجهاز إن وُجد (سيُراجَع عند أول اتصال).
      this.key = saved?.key ?? null;
      this.state = saved ? "unlocked" : "unknown";
      return this.state;
    }
    if (!row) {
      if (saved) await this.device.remove(this.userId);
      this.key = null;
      this.state = "none";
    } else if (saved && saved.fingerprint === row.wrapped_key) {
      this.key = saved.key;
      this.state = "unlocked";
    } else {
      if (saved) await this.device.remove(this.userId);
      this.key = null;
      this.state = "locked";
    }
    return this.state;
  }

  /** أول مرة: مفتاح جديد يُلف بعبارة السر ويُرفع ملفوفًا. */
  async setup(passphrase: string): Promise<void> {
    if (passphrase.normalize("NFKC").length < MIN_PASSPHRASE_LENGTH) throw new VaultError("too_short");
    const existing = await this.readRow();
    if (existing) throw new VaultError("exists");
    const { key, wrapped } = await createVaultKey(passphrase, this.iterations);
    try {
      await this.rows.insert(toRow(wrapped));
    } catch {
      throw new VaultError("network");
    }
    await this.adopt(key, wrapped.wrappedKey);
  }

  /** جهاز جديد: إدخال العبارة يفك المفتاح الملفوف. */
  async unlock(passphrase: string): Promise<void> {
    const row = await this.readRow();
    if (!row) throw new VaultError("missing");
    let key: CryptoKey;
    try {
      key = await unlockVaultKey(toBundle(row), passphrase);
    } catch {
      throw new VaultError("wrong_passphrase");
    }
    await this.adopt(key, row.wrapped_key);
  }

  /** تغيير العبارة: نفس المفتاح بلفّة جديدة. الأجهزة الأخرى ستُسأل عن العبارة الجديدة. */
  async changePassphrase(current: string, next: string): Promise<void> {
    if (next.normalize("NFKC").length < MIN_PASSPHRASE_LENGTH) throw new VaultError("too_short");
    const row = await this.readRow();
    if (!row) throw new VaultError("missing");
    let wrapped: WrappedKey;
    let key: CryptoKey;
    try {
      wrapped = await rewrapVaultKey(toBundle(row), current, next, this.iterations);
      key = await unlockVaultKey(wrapped, next);
    } catch {
      throw new VaultError("wrong_passphrase");
    }
    try {
      await this.rows.update(toRow(wrapped));
    } catch {
      throw new VaultError("network");
    }
    await this.adopt(key, wrapped.wrappedKey);
  }

  /**
   * نسيان العبارة: مفتاح جديد بعبارة جديدة. ما رُفع بالمفتاح القديم يبقى على السيرفر غير مقروء إلى الأبد؛
   * النسخ الموجودة على الأجهزة لا تُمس. لا طريق آخر: لا أحد غير صاحب العبارة يقدر يفك المفتاح القديم.
   */
  async resetWithNewPassphrase(passphrase: string): Promise<void> {
    if (passphrase.normalize("NFKC").length < MIN_PASSPHRASE_LENGTH) throw new VaultError("too_short");
    const row = await this.readRow();
    if (!row) throw new VaultError("missing");
    const { key, wrapped } = await createVaultKey(passphrase, this.iterations);
    try {
      await this.rows.update(toRow(wrapped));
    } catch {
      throw new VaultError("network");
    }
    await this.adopt(key, wrapped.wrappedKey);
  }

  /** عند الخروج: المفتاح لا يبقى على الجهاز. */
  async forget(): Promise<void> {
    await this.device.remove(this.userId);
    this.key = null;
    if (this.state === "unlocked") this.state = "locked";
  }

  private async readRow(): Promise<KeyRow | null> {
    try {
      return await this.rows.read();
    } catch {
      throw new VaultError("network");
    }
  }

  private async adopt(key: CryptoKey, fingerprint: string): Promise<void> {
    await this.device.save(this.userId, { key, fingerprint });
    this.key = key;
    this.state = "unlocked";
  }
}
