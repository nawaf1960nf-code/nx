import { describe, expect, it } from "vitest";
import { memoryDeviceKeyStore } from "@/lib/crypto/device-key";
import { ENCRYPTED_TABLES, encryptingRpc, openRow, sealRow } from "@/lib/crypto/encrypting-rpc";
import { createVaultKey, decryptJson, DecryptError, encryptJson, fromB64Url, KDF_ITERATIONS, rewrapVaultKey, toB64Url, unlockVaultKey, WrongPassphraseError } from "@/lib/crypto/vault";
import { VaultClient, VaultError, type KeyRow, type KeyRowStore } from "@/lib/crypto/vault-client";
import { linkIntentMatches, linkIntentValue } from "@/lib/auth/link-intent";

// عدد دورات صغير للاختبار فقط؛ الإنتاج 600 ألف (والقاعدة ترفض أقل من 300 ألف).
const FAST = 1000;
const PASS = "عبارة سر طويلة 123";

describe("vault: مفتاح البيانات وعبارة السر", () => {
  it("العبارة الصحيحة تفك، والخاطئة لا، والمفتاح الملفوف لا يحمل العبارة ولا المفتاح", async () => {
    const { key, wrapped } = await createVaultKey(PASS, FAST);
    expect(wrapped).toMatchObject({ version: 1, kdf: "PBKDF2-SHA256", iterations: FAST });
    expect(fromB64Url(wrapped.salt)).toHaveLength(16);
    expect(fromB64Url(wrapped.wrappedKey)).toHaveLength(12 + 32 + 16);
    expect(key.extractable).toBe(false);
    const sealed = await encryptJson(key, { x: 1 }, "t:1");
    const again = await unlockVaultKey(wrapped, PASS);
    expect(again.extractable).toBe(false);
    expect(await decryptJson(again, sealed, "t:1")).toEqual({ x: 1 });
    await expect(unlockVaultKey(wrapped, "عبارة أخرى تمامًا")).rejects.toBeInstanceOf(WrongPassphraseError);
    await expect(unlockVaultKey({ ...wrapped, salt: toB64Url(new Uint8Array(16)) }, PASS)).rejects.toBeInstanceOf(WrongPassphraseError);
  });

  it("الإعداد الافتراضي 600 ألف دورة، وكل لفّة بملح جديد", async () => {
    expect(KDF_ITERATIONS).toBe(600_000);
    const a = await createVaultKey(PASS, FAST);
    const b = await createVaultKey(PASS, FAST);
    expect(a.wrapped.salt).not.toBe(b.wrapped.salt);
    expect(a.wrapped.wrappedKey).not.toBe(b.wrapped.wrappedKey);
  });

  it("تغيير العبارة يبقي نفس المفتاح: القديم يُقرأ بالعبارة الجديدة، والعبارة القديمة لا تفك اللفّة الجديدة", async () => {
    const { key, wrapped } = await createVaultKey(PASS, FAST);
    const sealed = await encryptJson(key, "سر", "cycle_logs:1");
    const next = await rewrapVaultKey(wrapped, PASS, "العبارة الجديدة 456", FAST);
    expect(await decryptJson(await unlockVaultKey(next, "العبارة الجديدة 456"), sealed, "cycle_logs:1")).toBe("سر");
    await expect(unlockVaultKey(next, PASS)).rejects.toBeInstanceOf(WrongPassphraseError);
    await expect(rewrapVaultKey(wrapped, "خطأ", "x".repeat(10), FAST)).rejects.toBeInstanceOf(WrongPassphraseError);
  });

  it("النص المشفَّر: iv جديد كل مرة، ومربوط بسجله، وأي عبث يُكشف", async () => {
    const { key } = await createVaultKey(PASS, FAST);
    const a = await encryptJson(key, { note: "ملاحظة" }, "cycle_logs:abc");
    const b = await encryptJson(key, { note: "ملاحظة" }, "cycle_logs:abc");
    expect(a).not.toBe(b);
    expect(a).toMatch(/^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$/);
    expect(a).not.toContain("ملاحظة");
    // منقول إلى سجل آخر أو جدول آخر: لا يُفك.
    await expect(decryptJson(key, a, "cycle_logs:other")).rejects.toBeInstanceOf(DecryptError);
    await expect(decryptJson(key, a, "body_metrics:abc")).rejects.toBeInstanceOf(DecryptError);
    // بايت واحد متغيّر.
    const parts = a.split(".");
    const bytes = fromB64Url(parts[2]);
    bytes[0] ^= 1;
    await expect(decryptJson(key, `${parts[0]}.${parts[1]}.${toB64Url(bytes)}`, "cycle_logs:abc")).rejects.toBeInstanceOf(DecryptError);
    await expect(decryptJson(key, "v2.x.y", "cycle_logs:abc")).rejects.toBeInstanceOf(DecryptError);
    await expect(decryptJson((await createVaultKey("مفتاح آخر", FAST)).key, a, "cycle_logs:abc")).rejects.toBeInstanceOf(DecryptError);
  });
});

describe("encryptingRpc: طبقة التشفير بين المحرك وسوبابيس", () => {
  const cycle = { id: "c1", user_id: "u", device_id: "d", client_rev: 1, created_at: "t", updated_at: "t", deleted_at: null, logged_on: "2026-03-03", kind: "period_start", flow: 2, note: "خاص" };
  const metric = { id: "m1", user_id: "u", device_id: "d", client_rev: 1, created_at: "t", updated_at: "t", deleted_at: null, measured_on: "2026-03-01", measured_at: "2026-03-01T05:30:00.000Z", weight_g: 78500, measurements_mm: { waist: 842 }, body_fat_permille: 182, note: null };
  const set = { id: "s1", user_id: "u", device_id: "d", client_rev: 1, weight_g: 80000, reps: 8 };

  it("sealRow/openRow: الأعمدة الخاصة تُستبدل بقيم ثابتة وتعود كما كانت، والبيانات الوصفية تبقى", async () => {
    const { key } = await createVaultKey(PASS, FAST);
    const sealed = await sealRow(key, "body_metrics", metric);
    expect(sealed).toMatchObject({ id: "m1", client_rev: 1, measured_on: "1970-01-01", measured_at: "1970-01-01T00:00:00.000Z", weight_g: null, measurements_mm: {}, body_fat_permille: null, note: null });
    expect(JSON.stringify(sealed)).not.toMatch(/78500|842|182|2026-03-01/);
    expect(await openRow(key, "body_metrics", sealed)).toEqual(metric);
    // كل عمود خاص في الجدول مشمول بالتشفير (لو أُضيف عمود ولم يُذكر هنا يظهر صريحًا).
    for (const [tbl, row] of [["cycle_logs", cycle], ["body_metrics", metric]] as const) {
      const meta = new Set(["id", "user_id", "device_id", "client_rev", "created_at", "updated_at", "deleted_at"]);
      expect(Object.keys(row).filter((k) => !meta.has(k)).sort()).toEqual([...ENCRYPTED_TABLES[tbl].columns].sort());
    }
  });

  function fakeServer() {
    const received: { tbl: string; row: Record<string, unknown> }[][] = [];
    const stored: { tbl: string; server_rev: number; row_data: Record<string, unknown> }[] = [];
    const client = {
      rpc: async (fn: string, args: Record<string, unknown>) => {
        if (fn === "sync_push") {
          const changes = args.p_changes as { tbl: string; row: Record<string, unknown> }[];
          received.push(changes);
          return { data: changes.map((c) => { stored.push({ tbl: c.tbl, server_rev: stored.length + 1, row_data: c.row }); return { tbl: c.tbl, id: c.row.id, status: "ok", server_rev: stored.length }; }), error: null, status: 200 };
        }
        if (fn === "sync_pull") return { data: stored, error: null, status: 200 };
        return { data: "passthrough", error: null, status: 200 };
      },
    };
    return { client: client as never, received, stored };
  }
  const call = (rpc: unknown, fn: string, args: Record<string, unknown>) => (rpc as { rpc: (f: string, a: Record<string, unknown>) => Promise<{ data: unknown }> }).rpc(fn, args);

  it("بمفتاح: السيرفر لا يستلم إلا نصًا مشفَّرًا للجداول الخاصة، والتمارين تمر كما هي، والسحب يعيد الأصل", async () => {
    const { key } = await createVaultKey(PASS, FAST);
    const server = fakeServer();
    const rpc = encryptingRpc(server.client, { getKey: async () => key });
    const res = await call(rpc, "sync_push", { p_changes: [{ tbl: "set_logs", base: null, row: set }, { tbl: "cycle_logs", base: null, row: cycle }, { tbl: "body_metrics", base: null, row: metric }] });
    expect((res.data as { id: string; status: string }[]).map((r) => [r.id, r.status])).toEqual([["s1", "ok"], ["c1", "ok"], ["m1", "ok"]]);
    const wire = JSON.stringify(server.received);
    expect(wire).toContain("80000"); // وزن التمرين غير مشفَّر (مقصود)
    for (const secret of ["خاص", "period_start", "2026-03-03", "78500", "842", "2026-03-01"]) expect(wire, secret).not.toContain(secret);
    expect(server.received[0][1].row.enc).toMatch(/^v1\./);
    const pulled = (await call(rpc, "sync_pull", { p_since: 0, p_limit: 500 })).data as { tbl: string; row_data: Record<string, unknown> }[];
    expect(pulled.map((r) => r.row_data)).toEqual([set, cycle, metric]);
    expect((await call(rpc, "other_fn", {})).data).toBe("passthrough");
  });

  it("بلا مفتاح: السجلات الخاصة لا تُرسل أصلًا وتبقى بلا تأكيد، والتمارين تُرفع وتُؤكَّد في مواضعها", async () => {
    const server = fakeServer();
    const held: [string, number][] = [];
    const rpc = encryptingRpc(server.client, { getKey: async () => null, onHeld: (d, n) => held.push([d, n]) });
    const res = await call(rpc, "sync_push", { p_changes: [{ tbl: "cycle_logs", base: null, row: cycle }, { tbl: "set_logs", base: null, row: set }, { tbl: "body_metrics", base: null, row: metric }] });
    // نفس طول وترتيب الطلب: الرد المحجوز بلا معرّف، فلا يطابقه المحرك مع أي سجل (= يبقى في الصندوق الصادر).
    expect((res.data as { id: string; status: string }[]).map((r) => [r.id, r.status])).toEqual([["", "held"], ["s1", "ok"], ["", "held"]]);
    expect(server.received).toEqual([[{ tbl: "set_logs", base: null, row: set }]]);
    expect(held).toEqual([["push", 2]]);
    // دفعة كلها خاصة: لا نداء للسيرفر إطلاقًا.
    await call(rpc, "sync_push", { p_changes: [{ tbl: "cycle_logs", base: null, row: cycle }] });
    expect(server.received).toHaveLength(1);
  });

  it("السحب بلا مفتاح أو بمفتاح آخر: الصف الخاص يُتجاوز (المؤشر يتقدم) ولا يُسلَّم للمحرك شيء منه", async () => {
    const { key } = await createVaultKey(PASS, FAST);
    const server = fakeServer();
    await call(encryptingRpc(server.client, { getKey: async () => key }), "sync_push", { p_changes: [{ tbl: "set_logs", base: null, row: set }, { tbl: "cycle_logs", base: null, row: cycle }] });
    for (const getKey of [async () => null, async () => (await createVaultKey("مفتاح آخر", FAST)).key]) {
      const held: number[] = [];
      const pulled = (await call(encryptingRpc(server.client, { getKey, onHeld: (_d, n) => held.push(n) }), "sync_pull", { p_since: 0, p_limit: 500 })).data as { tbl: string; server_rev: number; row_data: Record<string, unknown> }[];
      expect(pulled).toEqual([{ tbl: "set_logs", server_rev: 1, row_data: set }, { tbl: "__held", server_rev: 2, row_data: {} }]);
      expect(held).toEqual([1]);
    }
  });
});

describe("VaultClient: حالة التشفير لحساب على جهاز", () => {
  function rows(initial: KeyRow | null = null, opts: { offline?: () => boolean } = {}): KeyRowStore & { row: KeyRow | null } {
    const state = {
      row: initial,
      read: async () => {
        if (opts.offline?.()) throw new Error("offline");
        return state.row;
      },
      insert: async (row: KeyRow) => {
        if (state.row) throw new Error("23505");
        state.row = row;
      },
      update: async (row: KeyRow) => {
        state.row = row;
      },
    };
    return state;
  }

  it("الضبط ثم جهاز ثانٍ يفك بنفس العبارة؛ السيرفر يحمل المفتاح ملفوفًا فقط", async () => {
    const server = rows();
    const phone = new VaultClient("u1", server, memoryDeviceKeyStore(), FAST);
    expect(await phone.refresh()).toBe("none");
    expect(await phone.getKey()).toBeNull();
    await expect(phone.setup("قصير")).rejects.toMatchObject({ code: "too_short" });
    await phone.setup(PASS);
    expect(phone.status).toBe("unlocked");
    expect(server.row).toMatchObject({ kdf: "PBKDF2-SHA256", iterations: FAST });
    expect(JSON.stringify(server.row)).not.toContain(PASS);
    const sealed = await encryptJson((await phone.getKey())!, "قياس", "body_metrics:1");

    const laptop = new VaultClient("u1", server, memoryDeviceKeyStore(), FAST);
    expect(await laptop.refresh()).toBe("locked");
    expect(await laptop.getKey()).toBeNull();
    await expect(laptop.unlock("عبارة خاطئة")).rejects.toMatchObject({ code: "wrong_passphrase" });
    expect(laptop.status).toBe("locked");
    await laptop.unlock(PASS);
    expect(await decryptJson((await laptop.getKey())!, sealed, "body_metrics:1")).toBe("قياس");
    await expect(laptop.setup(PASS)).rejects.toMatchObject({ code: "exists" });
  });

  it("المفتاح يبقى على الجهاز بين الزيارات، ويُمسح عند الخروج", async () => {
    const server = rows();
    const device = memoryDeviceKeyStore();
    await new VaultClient("u1", server, device, FAST).setup(PASS);
    const next = new VaultClient("u1", server, device, FAST);
    expect(await next.refresh()).toBe("unlocked");
    await next.forget();
    expect(next.status).toBe("locked");
    expect(await next.getKey()).toBeNull();
    expect(await new VaultClient("u1", server, device, FAST).refresh()).toBe("locked");
    // حساب آخر على نفس الجهاز لا يرى مفتاح الأول.
    expect(await device.load("u2")).toBeNull();
  });

  it("تغيير العبارة من جهاز يقفل الأجهزة الأخرى حتى تُدخل الجديدة", async () => {
    const server = rows();
    const a = new VaultClient("u1", server, memoryDeviceKeyStore(), FAST);
    await a.setup(PASS);
    const deviceB = memoryDeviceKeyStore();
    const b = new VaultClient("u1", server, deviceB, FAST);
    await b.unlock(PASS);
    const sealed = await encryptJson((await a.getKey())!, 1, "x:1");
    await expect(a.changePassphrase("خطأ", "جديدة 12345")).rejects.toMatchObject({ code: "wrong_passphrase" });
    await a.changePassphrase(PASS, "جديدة 12345");
    expect(await b.refresh()).toBe("locked");
    await expect(b.unlock(PASS)).rejects.toBeInstanceOf(VaultError);
    await b.unlock("جديدة 12345");
    expect(await decryptJson((await b.getKey())!, sealed, "x:1")).toBe(1);
  });

  it("نسيان العبارة: مفتاح جديد، والقديم المرفوع لا يُفك به (لا باب خلفي)", async () => {
    const server = rows();
    const a = new VaultClient("u1", server, memoryDeviceKeyStore(), FAST);
    await a.setup(PASS);
    const old = await encryptJson((await a.getKey())!, "قديم", "x:1");
    const fresh = new VaultClient("u1", server, memoryDeviceKeyStore(), FAST);
    await fresh.refresh();
    await fresh.resetWithNewPassphrase("بداية جديدة 99");
    expect(fresh.status).toBe("unlocked");
    await expect(decryptJson((await fresh.getKey())!, old, "x:1")).rejects.toBeInstanceOf(DecryptError);
    expect(await a.refresh()).toBe("locked");
  });

  it("بدون نت: مفتاح الجهاز يُستخدم إن وُجد، وإلا الحالة مجهولة (تُحجز السجلات الخاصة)", async () => {
    let offline = false;
    const server = rows(null, { offline: () => offline });
    const device = memoryDeviceKeyStore();
    await new VaultClient("u1", server, device, FAST).setup(PASS);
    offline = true;
    expect(await new VaultClient("u1", server, device, FAST).refresh()).toBe("unlocked");
    const blank = new VaultClient("u1", server, memoryDeviceKeyStore(), FAST);
    expect(await blank.refresh()).toBe("unknown");
    expect(await blank.getKey()).toBeNull();
    await expect(blank.unlock(PASS)).rejects.toMatchObject({ code: "network" });
  });
});

describe("link intent (AUD-01)", () => {
  it("بصمة ثابتة للإيميل بلا حساسية للحروف، لا تحمل الإيميل، وتختلف بالملح", async () => {
    const v = await linkIntentValue("Sara@Example.com ", "salt");
    expect(v).toMatch(/^[0-9a-f]{32}$/);
    expect(v).toBe(await linkIntentValue("sara@example.com", "salt"));
    expect(v).not.toBe(await linkIntentValue("sara@example.com", "other"));
    expect(v).not.toContain("sara");
  });
  it("رابط لحساب آخر، أو بلا كوكي، أو بكوكي معبوث به: لا يطابق", async () => {
    const v = await linkIntentValue("victim@example.com", "salt");
    expect(await linkIntentMatches(v, "victim@example.com", "salt")).toBe(true);
    expect(await linkIntentMatches(v, "attacker@example.com", "salt")).toBe(false);
    expect(await linkIntentMatches(null, "victim@example.com", "salt")).toBe(false);
    expect(await linkIntentMatches("", "victim@example.com", "salt")).toBe(false);
    expect(await linkIntentMatches("1", "victim@example.com", "salt")).toBe(false);
    expect(await linkIntentMatches(v, null, "salt")).toBe(false);
    expect(await linkIntentMatches(v.toUpperCase(), "victim@example.com", "salt")).toBe(false);
  });
});
