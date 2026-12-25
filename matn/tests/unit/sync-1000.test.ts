import { describe, expect, it } from "vitest";
import { sameContent } from "@/lib/db/ids";
import type { SetLog } from "@/lib/domain/types";
import { SyncEngine } from "@/lib/sync/engine";
import { MemoryServer, MemoryServerTransport, type Fault } from "@/lib/sync/memory-transport";
import { fakeClock, mulberry32, omit, openDevice, seededUuid, SYNC_META_KEYS, uniqueDbName, USER_A, type Device } from "./sync-helpers";

/**
 * اختبار الألف مجموعة.
 *
 * جهازان لنفس الحساب (قاعدتا IndexedDB منفصلتان) يسجلان 1000 مجموعة وسط فوضى مقصودة:
 * انقطاع قبل وصول الطلب، انقطاع بعد أن طبّقه السيرفر (ضاع التأكيد)، مهلات، تسليم مكرر،
 * طلبات تصل بترتيب معكوس، فترات بدون نت، «قتل» التطبيق وسط الرفع ثم إعادة بنائه من القاعدة،
 * وتعديل نفس المجموعة على الجهازين.
 *
 * في النهاية تُقارن كل مجموعة بالحقيقة: صفر مفقود، صفر مكرر، صفر متغير،
 * وكل تعديلين متعارضين ظاهران كتعارض بنسختيه (لا دمج ولا كتابة صامتة).
 */

interface Version {
  weightG: number;
  deleted: boolean;
  parent: number | null;
  by: string;
}

interface Truth {
  original: SetLog;
  versions: Version[];
}

interface Sim extends Device {
  label: "A" | "B";
  transport: MemoryServerTransport;
  engine: SyncEngine;
  sessionId: string | null;
  setsInSession: number;
  offlineUntil: number;
  knownSets: string[];
}

const TOTAL_SETS = 1000;
const EXERCISES = ["bench-press", "squat", "deadlift", "row", "ohp", "leg-press", "curl", "pulldown"];

function versionKey(weightG: number | null, deleted: boolean): string {
  return `${weightG}|${deleted ? "x" : "o"}`;
}

async function runChaos(seed: number) {
  const rand = mulberry32(seed);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rand() * list.length)];
  const clock = fakeClock();
  const uuid = seededUuid(rand);
  const server = new MemoryServer();
  const stats: Record<string, number> = { kills: 0, restarts: 0, syncs: 0, edits: 0, deletes: 0, offline: 0, delivered: 0 };
  const faultCount: Record<string, number> = {};

  const nextFault = (): Fault => {
    const r = rand();
    const f: Fault =
      r < 0.56 ? "none"
      : r < 0.64 ? "drop_before"
      : r < 0.73 ? "drop_after"
      : r < 0.78 ? "timeout_before"
      : r < 0.83 ? "timeout_after"
      : r < 0.88 ? "duplicate"
      : r < 0.93 ? "reorder"
      : r < 0.965 ? "hang_before"
      : "hang_after";
    faultCount[f] = (faultCount[f] ?? 0) + 1;
    return f;
  };

  let chaos = true;
  const boot = (label: "A" | "B", name: string, prev?: Sim): Sim => {
    const dev = openDevice(name, { now: clock.now, uuid });
    const transport = new MemoryServerTransport(server, USER_A, { nextFault: () => (chaos ? nextFault() : "none") });
    const engine = new SyncEngine({ db: dev.db, transport, userId: USER_A, now: clock.now, random: rand, batchSize: 25, pullLimit: 60 });
    return {
      ...dev,
      label,
      transport,
      engine,
      sessionId: prev?.sessionId ?? null,
      setsInSession: prev?.setsInSession ?? 0,
      offlineUntil: prev?.offlineUntil ?? 0,
      knownSets: prev?.knownSets ?? [],
    };
  };

  const devices: Record<"A" | "B", Sim> = {
    A: boot("A", uniqueDbName(`chaos-${seed}-A`)),
    B: boot("B", uniqueDbName(`chaos-${seed}-B`)),
  };

  /** «قتل» الجهاز: المحرك يموت، القاعدة تُغلق، الاتصال ينقطع؛ ثم يُعاد بناء كل شيء من القاعدة المحفوظة. */
  const kill = (label: "A" | "B") => {
    const d = devices[label];
    d.engine.dispose();
    d.db.close();
    d.transport.abortHanging();
    devices[label] = boot(label, d.name, d);
  };

  const truth = new Map<string, Truth>();
  const sessions = new Map<string, { title: string; status: "active" | "done" }>();
  let revisions = 0;
  let logged = 0;

  const sync = async (label: "A" | "B") => {
    const d = devices[label];
    stats.syncs++;
    const run = d.engine.syncNow({ force: rand() < 0.6 });
    const outcome = await Promise.race([run.then(() => "done" as const), d.transport.whenHanging().then(() => "hang" as const)]);
    if (outcome === "hang" || d.transport.hangingCount > 0) {
      stats.kills++;
      kill(label);
      await run; // المحرك الميت يخرج بدون أن يكتب شيئًا
    }
  };

  for (let op = 0; logged < TOTAL_SETS || op < 2200; op++) {
    if (op > 20_000) throw new Error("simulation did not finish");
    clock.advance(Math.floor(rand() * 20_000));
    const label = rand() < 0.5 ? "A" : "B";
    const d = devices[label];
    d.transport.online = op >= d.offlineUntil;
    const r = rand();

    if (r < 0.5 && logged < TOTAL_SETS) {
      // تسجيل مجموعة جديدة (وجلسة جديدة كل ~30 مجموعة).
      if (!d.sessionId || d.setsInSession >= 20 + Math.floor(rand() * 20)) {
        if (d.sessionId) {
          await d.repo.finishSession(d.sessionId);
          (sessions.get(d.sessionId) as { status: string }).status = "done";
        }
        const { session } = await d.repo.startSession({ userId: USER_A, title: `${label}-${sessions.size}` }, { onExisting: "parallel" });
        sessions.set(session.id, { title: session.title, status: "active" });
        d.sessionId = session.id;
        d.setsInSession = 0;
      }
      const weightG = 20000 + logged * 250; // كل نسخة لها وزن فريد يعرّفها
      const set = await d.repo.logSet({
        sessionId: d.sessionId,
        exerciseId: pick(EXERCISES),
        loadType: "barbell_total",
        weightG,
        enteredValue: weightG / 1000,
        enteredUnit: "kg",
        reps: 1 + Math.floor(rand() * 15),
        rir: Math.floor(rand() * 4),
      });
      truth.set(set.id, { original: set, versions: [{ weightG, deleted: false, parent: null, by: label }] });
      d.knownSets.push(set.id);
      d.setsInSession++;
      logged++;
    } else if (r < 0.66) {
      // تعديل أو حذف مجموعة موجودة على هذا الجهاز (ربما سجّلها الجهاز الآخر).
      const local = await d.db.sets.toArray();
      if (local.length === 0) continue;
      // نفضّل المجموعات الحديثة: هناك يحصل التعديل المتزامن من الجهازين.
      const target = rand() < 0.7 ? local[local.length - 1 - Math.floor(rand() * Math.min(local.length, 15))] : pick(local);
      const t = truth.get(target.id) as Truth;
      const parent = t.versions.findIndex((v) => versionKey(v.weightG, v.deleted) === versionKey(target.weightG, target.deletedAt !== null));
      expect(parent, `seed ${seed}: device ${label} holds an unknown version of ${target.id}`).toBeGreaterThanOrEqual(0);
      if (rand() < 0.15 && target.deletedAt === null) {
        await d.repo.softDelete("sets", target.id);
        // الجهازان قد يحذفان نفس النسخة: هذه نفس النسخة (حذف + حذف ليس تعارضًا)، لا نسخة جديدة.
        const key = versionKey(target.weightG, true);
        if (!t.versions.some((v) => versionKey(v.weightG, v.deleted) === key)) {
          t.versions.push({ weightG: target.weightG as number, deleted: true, parent, by: label });
        }
        stats.deletes++;
      } else {
        const weightG = 300_000 + (stats.edits + 1) * 250; // فريد: أوزان التسجيل تنتهي عند 269,750
        await d.repo.updateSet(target.id, { weightG });
        t.versions.push({ weightG, deleted: target.deletedAt !== null, parent, by: label });
        stats.edits++;
        revisions++;
      }
    } else if (r < 0.9) {
      await sync(label);
    } else if (r < 0.94) {
      d.offlineUntil = op + 5 + Math.floor(rand() * 40);
      stats.offline++;
    } else if (r < 0.97) {
      stats.delivered += server.deliverDelayed();
    } else {
      stats.restarts++;
      kill(label);
    }
  }

  // النهاية: الشبكة سليمة، كل الطلبات المتأخرة تصل، والجهازان يزامنان إلى أن يهدأ كل شيء.
  chaos = false;
  for (const d of Object.values(devices)) if (d.sessionId) {
    await d.repo.finishSession(d.sessionId);
    (sessions.get(d.sessionId) as { status: string }).status = "done";
  }
  const settle = async () => {
    for (let round = 0; round < 12; round++) {
      server.deliverDelayed();
      let quiet = true;
      for (const label of ["A", "B"] as const) {
        const d = devices[label];
        d.transport.online = true;
        const report = await d.engine.syncNow({ force: true });
        expect(report.error, `seed ${seed}: settle sync failed`).toBeNull();
        if (report.pushed + report.pulled + report.remaining > 0) quiet = false;
      }
      if (quiet) return;
    }
    throw new Error(`seed ${seed}: devices did not settle`);
  };
  await settle();

  return { seed, server, devices, truth, sessions, revisions, stats, faultCount, settle, rand };
}

async function verify(run: Awaited<ReturnType<typeof runChaos>>) {
  const { seed, server, devices, truth, sessions, revisions } = run;
  const tag = `seed ${seed}`;

  // 1) صفر مفقود وصفر مكرر: نفس العدد ونفس المعرّفات في السيرفر والجهازين.
  const ids = [...truth.keys()].sort();
  expect(ids, tag).toHaveLength(TOTAL_SETS);
  expect(server.list("sets").map((s) => s.id).sort(), `${tag}: server sets`).toEqual(ids);
  for (const d of Object.values(devices)) {
    expect((await d.db.sets.toArray()).map((s) => s.id).sort(), `${tag}: device ${d.label} sets`).toEqual(ids);
    expect(await d.db.outbox.count(), `${tag}: device ${d.label} outbox`).toBe(0);
    expect((await d.db.sessions.toArray()).map((s) => s.id).sort(), `${tag}: device ${d.label} sessions`).toEqual([...sessions.keys()].sort());
    expect(await d.db.setRevisions.count(), `${tag}: device ${d.label} revisions`).toBe(revisions);
  }
  expect(server.list("sessions"), tag).toHaveLength(sessions.size);
  for (const s of server.list("sessions")) expect(s, tag).toMatchObject({ ...sessions.get(s.id), userId: USER_A });
  expect(server.list("setRevisions"), `${tag}: revisions on server`).toHaveLength(revisions);
  // لا عملية طُبقت على السيرفر أكثر من مرة مهما تكرر إرسالها.
  expect([...server.applyCount.values()].filter((n) => n !== 1), `${tag}: operations applied more than once`).toEqual([]);

  // 2) صفر متغير: كل مجموعة = ما سُجّل بالضبط + آخر تعديل؛ والتعديلات المتزامنة تعارض ظاهر بنسختيه.
  let conflicts = 0;
  let concurrentSets = 0;
  for (const [id, t] of truth) {
    const leaves = t.versions.map((_, i) => i).filter((i) => !t.versions.some((v) => v.parent === i));
    if (leaves.length > 1) concurrentSets++;
    const find = (rec: { weightG: unknown; deletedAt: unknown }) =>
      t.versions.findIndex((v) => versionKey(v.weightG, v.deleted) === versionKey(rec.weightG as number, rec.deletedAt !== null));
    const expectFields = (rec: Record<string, unknown>, where: string) => {
      // كل الحقول التي لم تُعدَّل مطابقة لما كُتب أول مرة.
      const original = omit(t.original, ["weightG", "deletedAt", ...SYNC_META_KEYS]);
      expect(rec, `${tag}: ${where} set ${id}`).toMatchObject(original);
    };

    const onServer = server.get("sets", id);
    expect(onServer, `${tag}: set ${id} missing on server`).toBeDefined();
    const serverVersion = find(onServer as never);
    expect(leaves, `${tag}: server holds a superseded or unknown version of ${id}`).toContain(serverVersion);
    expectFields(onServer as never, "server");

    const surfaced = new Set<number>([serverVersion]);
    for (const d of Object.values(devices)) {
      const local = (await d.db.sets.get(id)) as SetLog;
      expectFields(local as never, `device ${d.label}`);
      const open = (await d.db.conflicts.where("[table+recordId]").equals(["sets", id]).toArray()).filter((c) => c.resolvedAt === null);
      if (local.sync === "conflict") {
        conflicts++;
        expect(open, `${tag}: conflict without both versions on file`).toHaveLength(1);
        const mine = find(local);
        expect(mine, `${tag}: conflicted local version unknown`).toBeGreaterThanOrEqual(0);
        expect(mine, `${tag}: false conflict on ${id}`).not.toBe(serverVersion);
        expect(find(open[0].server as never), `${tag}: conflict's server side is stale`).toBe(serverVersion);
        expect(find(open[0].local as never), `${tag}: conflict's local side`).toBeGreaterThanOrEqual(0);
        surfaced.add(mine);
      } else {
        expect(local.sync, `${tag}: device ${d.label} set ${id}`).toBe("synced");
        expect(open, tag).toHaveLength(0);
        expect(sameContent(local, onServer as object), `${tag}: device ${d.label} differs from server on ${id}`).toBe(true);
      }
    }
    // كل نهاية في شجرة التعديلات ظاهرة: إما هي نسخة الحساب أو طرف في تعارض معروض. لا شيء اختفى بصمت.
    expect([...surfaced].sort(), `${tag}: versions of ${id} (leaves vs surfaced)`).toEqual([...leaves].sort());
  }
  return { conflicts, concurrentSets };
}

describe("1000 sets, two devices, hostile network", () => {
  const totals: Record<string, number> = {};
  const add = (key: string, n: number) => (totals[key] = (totals[key] ?? 0) + n);

  // بذور إضافية: SYNC_SEEDS=3,4,5 npx vitest run tests/unit/sync-1000.test.ts
  const seeds = process.env.SYNC_SEEDS ? process.env.SYNC_SEEDS.split(",").map(Number) : [1, 7, 42, 2026, 31337];
  for (const seed of seeds) {
    it(`seed ${seed}: zero lost, zero duplicated, zero changed, conflicts surfaced`, async () => {
      const run = await runChaos(seed);
      const { conflicts, concurrentSets } = await verify(run);
      expect(conflicts, `seed ${seed}: every concurrent edit shows as exactly one conflict`).toBe(concurrentSets);
      add("conflicts", conflicts);
      for (const [k, v] of Object.entries(run.stats)) add(k, v);
      for (const [k, v] of Object.entries(run.faultCount)) add(`fault:${k}`, v);

      // ثم المستخدم يحل كل تعارض (مرة يختار جهازه ومرة الحساب) والكل يتطابق.
      const chosen = new Map<string, number | null>();
      for (const d of Object.values(run.devices)) {
        for (const c of await d.repo.listConflicts(USER_A)) {
          const choice = run.rand() < 0.5 ? "local" : "server";
          const side = choice === "local" ? ((await d.db.sets.get(c.recordId)) as SetLog) : (c.server as unknown as SetLog);
          chosen.set(c.recordId, side.weightG);
          await d.repo.resolveConflict(c.id, choice);
        }
      }
      await run.settle();
      for (const d of Object.values(run.devices)) {
        expect(await d.repo.listConflicts(USER_A), `seed ${seed}`).toHaveLength(0);
        expect(await d.db.sets.count()).toBe(TOTAL_SETS);
        expect(await d.db.sets.where("[userId+sync]").equals([USER_A, "synced"]).count()).toBe(TOTAL_SETS);
        expect(await d.repo.getSyncStatus(USER_A)).toMatchObject({ level: "account", pending: 0, conflicts: 0, errors: 0 });
      }
      for (const [id, weightG] of chosen) {
        expect(run.server.get("sets", id)?.weightG, `seed ${seed}: chosen version of ${id}`).toBe(weightG);
        for (const d of Object.values(run.devices)) expect((await d.db.sets.get(id))?.weightG).toBe(weightG);
      }
      expect(run.server.list("sets")).toHaveLength(TOTAL_SETS);

      for (const d of Object.values(run.devices)) {
        d.engine.dispose();
        d.db.close();
        await d.db.delete();
      }
    });
  }

  it("the chaos actually happened (every fault kind, kills and conflicts were exercised)", () => {
    for (const fault of ["drop_before", "drop_after", "timeout_before", "timeout_after", "duplicate", "reorder", "hang_before", "hang_after"]) {
      expect(totals[`fault:${fault}`] ?? 0, fault).toBeGreaterThan(20);
    }
    expect(totals.kills).toBeGreaterThan(20);
    expect(totals.restarts).toBeGreaterThan(20);
    expect(totals.conflicts).toBeGreaterThan(20);
    expect(totals.edits).toBeGreaterThan(500);
    expect(totals.deletes).toBeGreaterThan(50);
    expect(totals.offline).toBeGreaterThan(50);
    expect(totals.delivered).toBeGreaterThan(20);
    console.info("sync-1000 totals", JSON.stringify(totals));
  });
});
