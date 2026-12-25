import "fake-indexeddb/auto";
import { MatnDB } from "@/lib/db/db";
import { createRepo, type Repo } from "@/lib/db/repo";
import type { Migration } from "@/lib/db/schema";

/** مولّد أرقام عشوائية ببذرة: نفس البذرة = نفس التسلسل، فيتكرر أي فشل بالضبط. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededUuid(rand: () => number): () => string {
  const hex = (n: number) => Array.from({ length: n }, () => Math.floor(rand() * 16).toString(16)).join("");
  return () => `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`;
}

/** ساعة وهمية تتقدم ثانية مع كل قراءة، فتكون كل الأوقات مرتبة ومحددة. */
export function fakeClock(startIso = "2026-01-01T06:00:00.000Z") {
  let t = Date.parse(startIso);
  return {
    now: () => new Date((t += 1000)),
    advance: (ms: number) => {
      t += ms;
    },
    peek: () => new Date(t),
  };
}

let counter = 0;
export function uniqueDbName(label = "db"): string {
  return `matn-test-${label}-${process.pid}-${Date.now()}-${++counter}`;
}

export interface Device {
  name: string;
  db: MatnDB;
  repo: Repo;
}

export function openDevice(
  name: string,
  opts: { now?: () => Date; uuid?: () => string; migrations?: readonly Migration[] } = {},
): Device {
  const db = opts.migrations ? new MatnDB(name, opts.migrations) : new MatnDB(name);
  return { name, db, repo: createRepo(db, { now: opts.now, uuid: opts.uuid }) };
}

export const USER_A = "11111111-1111-4111-8111-111111111111";
export const USER_B = "22222222-2222-4222-8222-222222222222";

/** نسخة من الكائن بدون المفاتيح المذكورة. */
export function omit<T extends object>(obj: T, keys: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = { ...(obj as Record<string, unknown>) };
  for (const k of keys) delete out[k];
  return out;
}

export const SYNC_META_KEYS = ["rev", "deviceId", "updatedAt", "baseServerRev", "sync"] as const;
