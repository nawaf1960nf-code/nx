import type { TestDb } from "./pg-helpers";

export const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const ENC = "v1.AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAAAAAAAA";

/** نداء دالة كـ authenticated بهوية uid، ويرجع JSON الناتج. */
export async function rpc<T = Record<string, unknown>>(db: TestDb, uid: string | null, call: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.as(uid).query<{ r: T }>(`select public.${call} as r`, params);
  return rows[0].r;
}

/** جلسة منتهية بملاحظة خاصة وجاهزية + مجموعات، تُدرج كما يدرجها السيرفر (بلا المرور بالعميل). */
export async function seedSession(db: TestDb, user: string, n: number, opts: { hoursAgo?: number; note?: string; title?: string; status?: string; sets?: number; pr?: boolean } = {}) {
  const at = new Date(Date.now() - (opts.hoursAgo ?? 1) * 3600_000);
  const end = new Date(at.getTime() + 45 * 60_000);
  const id = uuid(n);
  await db.admin.query(
    `insert into public.workout_sessions (id, user_id, device_id, client_rev, server_rev, created_at, updated_at, server_updated_at, title, started_at, ended_at, status, readiness, note, program_id, day_id, week_index)
     values ($1, $2, 'dev', 1, 0, $3, $3, now(), $4, $3, $5, $6, $7, $8, 'prog', 'day-a', 1)`,
    [id, user, at.toISOString(), opts.title ?? "Push day", end.toISOString(), opts.status ?? "done", JSON.stringify({ sleep: 2, soreness: 4 }), opts.note ?? "SECRET-NOTE knee hurts"],
  );
  for (let i = 0; i < (opts.sets ?? 3); i++) {
    await db.admin.query(
      `insert into public.set_logs (id, user_id, device_id, client_rev, server_rev, created_at, updated_at, server_updated_at, session_id, exercise_id, set_index, kind, load_type, weight_g, reps, rir, machine_label, performed_at, is_pr)
       values ($1, $2, 'dev', 1, 0, $3, $3, now(), $4, $5, $6, 'work', 'barbell_total', $7, 5, 2, 'SECRET-MACHINE', $3, $8)`,
      [uuid(n * 100 + i), user, at.toISOString(), id, i < 2 ? "barbell-bench-press" : "barbell-squat", i, 80000 + i * 2500, opts.pr === true && i === 0],
    );
  }
  return id;
}

/** بيانات خاصة لا يجوز أن تظهر لأي طرف آخر: قياسات ودورة (مشفّرة)، إعدادات فيها أجوبة البداية، تغذية. */
export async function seedPrivate(db: TestDb, user: string, n: number) {
  await db.admin.query(
    `insert into public.body_metrics (id, user_id, device_id, client_rev, server_rev, created_at, updated_at, server_updated_at, measured_on, measured_at, enc)
     values ($1, $2, 'dev', 1, 0, now(), now(), now(), '1970-01-01', '1970-01-01T00:00:00Z', $3)`,
    [uuid(n), user, ENC],
  );
  await db.admin.query(
    `insert into public.cycle_logs (id, user_id, device_id, client_rev, server_rev, created_at, updated_at, server_updated_at, logged_on, kind, enc)
     values ($1, $2, 'dev', 1, 0, now(), now(), now(), '1970-01-01', 'note', $3)`,
    [uuid(n + 1), user, ENC],
  );
  await db.admin.query(
    `insert into public.user_records (id, user_id, device_id, client_rev, server_rev, created_at, updated_at, server_updated_at, kind, data)
     values ($1, $2, 'dev', 1, 0, now(), now(), now(), 'settings', $3), ($4, $2, 'dev', 1, 0, now(), now(), now(), 'nutritionLogs', $5)`,
    [uuid(n + 2), user, JSON.stringify({ onboarding: { injuries: "SECRET-ONBOARDING" } }), uuid(n + 3), JSON.stringify({ note: "SECRET-NUTRITION" })],
  );
}

export async function seedProgram(db: TestDb, user: string, n: number) {
  await db.admin.query(
    `insert into public.user_records (id, user_id, device_id, client_rev, server_rev, created_at, updated_at, server_updated_at, kind, data)
     values ($1, $2, 'dev', 1, 0, now(), now(), now(), 'userPrograms', $3)`,
    [uuid(n), user, JSON.stringify({ active: true, startedOn: "2026-12-01", weekOrder: null, program: { id: "ppl", daysPerWeek: 4, title: { ar: "برنامج", en: "Program" }, days: [] } })],
  );
}

export const SECRETS = ["SECRET-NOTE", "SECRET-MACHINE", "SECRET-ONBOARDING", "SECRET-NUTRITION", "soreness", "readiness", ENC, "@example.com"];
export function expectNoSecrets(value: unknown, extra: string[] = []) {
  const text = JSON.stringify(value);
  for (const s of [...SECRETS, ...extra]) {
    if (text.includes(s)) throw new Error(`leak: found "${s}" in ${text.slice(0, 400)}`);
  }
}

export const P8_TABLES = [
  "partner_invites", "partner_links", "partner_shares", "partner_events",
  "trainer_profiles", "trainer_invites", "trainer_links", "trainer_shared_weights", "trainer_comments", "trainer_proposals", "trainer_events",
] as const;
