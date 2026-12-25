import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GUEST_USER_ID } from "@/lib/db/schema";
import { AccountSync } from "@/lib/session/account-sync";
import { wipeLocalAccountData } from "@/lib/session/local-wipe";
import { MemoryServer, MemoryServerTransport } from "@/lib/sync/memory-transport";
import { fakeClock, openDevice, uniqueDbName, USER_A, USER_B, type Device } from "./sync-helpers";

let server: MemoryServer;
let clock: ReturnType<typeof fakeClock>;
let devices: Device[];
let syncs: AccountSync[];

function device(label: string): Device {
  const d = openDevice(uniqueDbName(label), { now: clock.now });
  devices.push(d);
  return d;
}

function accountSync(d: Device): AccountSync {
  const s = new AccountSync({
    db: d.db,
    reownGuestData: (id) => d.repo.reownGuestData(id),
    createTransport: (userId) => new MemoryServerTransport(server, userId),
    autoStart: false, // لا مؤقتات ولا مستمعات متصفح في الاختبار؛ نستدعي syncNow صراحة
    engineOptions: { now: clock.now, random: () => 0.5 },
  });
  syncs.push(s);
  return s;
}

/** ضيف يسجّل جلسة فيها 3 مجموعات. */
async function guestWorkout(d: Device) {
  const { session } = await d.repo.startSession({ userId: GUEST_USER_ID, title: "صدر" }, { onExisting: "parallel" });
  const sets = [];
  for (const [i, weightG] of [60_000, 62_500, 65_000].entries()) {
    sets.push(await d.repo.logSet({ sessionId: session.id, exerciseId: "barbell-bench-press", setIndex: i, loadType: "barbell_total", weightG, reps: 8 - i, kind: "work" }));
  }
  return { session, sets };
}

beforeEach(() => {
  server = new MemoryServer();
  clock = fakeClock();
  devices = [];
  syncs = [];
});
afterEach(async () => {
  for (const s of syncs) await s.signOut();
  for (const d of devices) {
    d.db.close();
    await d.db.delete();
  }
});

describe("أول دخول: بيانات الضيف تنتقل للحساب وتُرفع", () => {
  it("لا يضيع ولا يتكرر شيء، ونفس المعرّفات", async () => {
    const phone = device("phone");
    const { session, sets } = await guestWorkout(phone);
    const sync = accountSync(phone);

    const result = await sync.signIn(USER_A);
    expect(result.userId).toBe(USER_A);
    expect(result.moved).toBeGreaterThanOrEqual(4); // جلسة + 3 مجموعات (+ إعدادات إن وُجدت)
    expect(sync.userId).toBe(USER_A);

    // محليًا: لا شيء بقي للضيف، والأعداد كما هي، والمعرّفات نفسها
    expect(await phone.db.sessions.where("userId").equals(GUEST_USER_ID).count()).toBe(0);
    expect(await phone.db.sets.where("userId").equals(GUEST_USER_ID).count()).toBe(0);
    expect(await phone.db.sessions.count()).toBe(1);
    expect(await phone.db.sets.count()).toBe(3);
    expect((await phone.db.sessions.get(session.id))?.userId).toBe(USER_A);
    const local = await phone.db.sets.orderBy("id").toArray();
    expect(local.map((s) => s.id).sort()).toEqual(sets.map((s) => s.id).sort());
    expect(local.map((s) => s.weightG).sort()).toEqual([60_000, 62_500, 65_000]);

    // الرفع
    const report = await sync.syncNow();
    expect(report).not.toBeNull();
    expect((await phone.repo.getSyncStatus(USER_A)).pending).toBe(0);
    expect(await phone.db.outbox.count()).toBe(0);

    // جهاز ثانٍ بنفس الحساب يستلم نفس السجلات بالضبط
    const laptop = device("laptop");
    const sync2 = accountSync(laptop);
    await sync2.signIn(USER_A);
    await sync2.syncNow();
    expect(await laptop.db.sessions.count()).toBe(1);
    const pulled = await laptop.db.sets.where("userId").equals(USER_A).toArray();
    expect(pulled.map((s) => s.id).sort()).toEqual(sets.map((s) => s.id).sort());
    expect(pulled.map((s) => s.weightG).sort()).toEqual([60_000, 62_500, 65_000]);
    expect(pulled.map((s) => s.reps).sort()).toEqual([6, 7, 8]);
  });

  it("الدخول مرتين (أو تحديث الصفحة) لا ينقل ولا يرفع شيئًا مرتين", async () => {
    const phone = device("phone");
    await guestWorkout(phone);
    const sync = accountSync(phone);
    await sync.signIn(USER_A);
    expect((await sync.signIn(USER_A)).moved).toBe(0);
    await sync.syncNow();
    await sync.syncNow();

    // «تحديث الصفحة»: كائن جديد على نفس القاعدة
    const again = accountSync(phone);
    expect((await again.signIn(USER_A)).moved).toBe(0);
    await again.syncNow();
    expect(await phone.db.sets.count()).toBe(3);
    expect(await phone.db.sessions.count()).toBe(1);

    const laptop = device("laptop");
    const sync2 = accountSync(laptop);
    await sync2.signIn(USER_A);
    await sync2.syncNow();
    expect(await laptop.db.sets.count()).toBe(3);
    expect(await laptop.db.sessions.count()).toBe(1);
  });

  it("نداءان متزامنان للدخول لا ينقلان مرتين", async () => {
    const phone = device("phone");
    await guestWorkout(phone);
    const sync = accountSync(phone);
    const [a, b] = await Promise.all([sync.signIn(USER_A), sync.signIn(USER_A)]);
    expect(a.moved + b.moved).toBe(a.moved > 0 ? a.moved : b.moved);
    expect(Math.min(a.moved, b.moved)).toBe(0);
    expect(await phone.db.sets.count()).toBe(3);
  });

  it("انقطاع النت وقت الدخول: البيانات تبقى محليًا في الصندوق الصادر وتُرفع لاحقًا", async () => {
    const phone = device("phone");
    await guestWorkout(phone);
    let offline = true;
    const sync = new AccountSync({
      db: phone.db,
      reownGuestData: (id) => phone.repo.reownGuestData(id),
      createTransport: (userId) => new MemoryServerTransport(server, userId, { nextFault: () => (offline ? "drop_before" : "none") }),
      autoStart: false,
      engineOptions: { now: clock.now, random: () => 0.5, backoff: { baseMs: 1, maxMs: 1 } },
    });
    syncs.push(sync);
    await sync.signIn(USER_A);
    await sync.syncNow();
    expect(await phone.db.sets.count()).toBe(3);
    expect((await phone.repo.getSyncStatus(USER_A)).pending).toBeGreaterThanOrEqual(4);

    offline = false;
    clock.advance(60_000);
    await sync.syncNow();
    expect((await phone.repo.getSyncStatus(USER_A)).pending).toBe(0);
  });
});

describe("الخروج", () => {
  it("يوقف المزامنة ويبقي نسخة الجهاز كما هي، والضيف بعده يبدأ فارغًا", async () => {
    const phone = device("phone");
    await guestWorkout(phone);
    const sync = accountSync(phone);
    await sync.signIn(USER_A);
    await sync.syncNow();
    await sync.signOut();

    expect(sync.userId).toBeNull();
    expect(await sync.syncNow()).toBeNull();
    // لم يُحذف شيء ولم يرجع شيء للضيف
    expect(await phone.db.sets.where("userId").equals(USER_A).count()).toBe(3);
    expect(await phone.db.sets.where("userId").equals(GUEST_USER_ID).count()).toBe(0);
    expect(await phone.repo.getActiveSession(GUEST_USER_ID)).toBeNull();
  });

  it("خروج قبل اكتمال الرفع: المعلّق يبقى ويُرفع عند الدخول التالي بنفس الحساب", async () => {
    const phone = device("phone");
    await guestWorkout(phone);
    const sync = accountSync(phone);
    await sync.signIn(USER_A);
    await sync.signOut(); // بلا أي مزامنة
    const pending = (await phone.repo.getSyncStatus(USER_A)).pending;
    expect(pending).toBeGreaterThanOrEqual(4);

    await sync.signIn(USER_A);
    await sync.syncNow();
    expect((await phone.repo.getSyncStatus(USER_A)).pending).toBe(0);
  });

  it("حساب آخر على نفس الجهاز لا يأخذ بيانات الحساب الأول ولا يرفعها", async () => {
    const phone = device("shared");
    await guestWorkout(phone);
    const sync = accountSync(phone);
    await sync.signIn(USER_A);
    await sync.signOut(); // معلّق لم يُرفع

    const b = await sync.signIn(USER_B);
    expect(b.moved).toBe(0);
    await sync.syncNow();
    expect(await phone.db.sets.where("userId").equals(USER_B).count()).toBe(0);
    expect(await phone.db.sets.where("userId").equals(USER_A).count()).toBe(3);

    // السيرفر لا يحمل شيئًا للحساب ب
    const other = device("b-laptop");
    const syncB = accountSync(other);
    await syncB.signIn(USER_B);
    await syncB.syncNow();
    expect(await other.db.sets.count()).toBe(0);
  });

  it("معرّف الضيف مرفوض كحساب", async () => {
    const phone = device("phone");
    const sync = accountSync(phone);
    await expect(sync.signIn(GUEST_USER_ID)).rejects.toThrow();
    await expect(sync.signIn("")).rejects.toThrow();
  });
});

describe("حذف الحساب: مسح نسخة الجهاز بعد تأكيد السيرفر", () => {
  it("يمسح سجلات الحساب فقط ويترك الضيف والحسابات الأخرى", async () => {
    const phone = device("phone");
    await guestWorkout(phone);
    const sync = accountSync(phone);
    await sync.signIn(USER_A);
    await sync.signOut();
    // ضيف جديد بعد الخروج يسجّل شيئًا
    const guest = await guestWorkout(phone);

    const removed = await wipeLocalAccountData(phone.db, USER_A);
    expect(removed).toBeGreaterThanOrEqual(4);
    expect(await phone.db.sets.where("userId").equals(USER_A).count()).toBe(0);
    expect(await phone.db.sessions.where("userId").equals(USER_A).count()).toBe(0);
    expect(await phone.db.outbox.where("userId").equals(USER_A).count()).toBe(0);
    expect(await phone.db.sets.where("userId").equals(GUEST_USER_ID).count()).toBe(3);
    expect((await phone.db.sessions.get(guest.session.id))?.userId).toBe(GUEST_USER_ID);
    expect((await phone.db.meta.get("deviceId"))?.value).toBeTruthy();
  });

  it("يرفض مسح الضيف", async () => {
    const phone = device("phone");
    await expect(wipeLocalAccountData(phone.db, GUEST_USER_ID)).rejects.toThrow();
  });
});
