import type { SupabaseClient } from "@supabase/supabase-js";
import { decryptJson, encryptJson } from "./vault";

/**
 * طبقة تشفير بين محرك المزامنة وسوبابيس، على مستوى صف السيرفر (لا تغيّر lib/sync ولا lib/db):
 *
 * - الرفع: أعمدة السجل الخاصة تُجمع وتُشفَّر في العمود `enc` وتُرسل مكانها قيم ثابتة لا معنى لها.
 *   القاعدة ترفض أي صف غير مشفَّر في هذين الجدولين (قيد CHECK)، فلا يتسرب نص صريح حتى بخطأ برمجي.
 * - السحب: `enc` يُفك ويعود الصف بأعمدته كما يتوقعها المحرك.
 * - بلا مفتاح على هذا الجهاز: السجلات الخاصة لا تُرسل أصلًا (تبقى في الصندوق الصادر بلا تأكيد، أي لا تُحذف ولا تُعلَّم خطأ)،
 *   والقادم منها يُتجاوز. باقي السجلات (التمارين والأوزان) تمر كما هي ولا تتأخر.
 */

type RpcClient = Pick<SupabaseClient, "rpc">;
type Row = Record<string, unknown>;

interface EncryptedTable {
  /** الأعمدة التي تُشفَّر. */
  columns: readonly string[];
  /** ما يُكتب مكانها على السيرفر (يطابق قيد القاعدة). */
  placeholder: Row;
}

export const ENCRYPTED_TABLES: Record<string, EncryptedTable> = {
  cycle_logs: {
    columns: ["logged_on", "kind", "flow", "note"],
    placeholder: { logged_on: "1970-01-01", kind: "note", flow: null, note: null },
  },
  body_metrics: {
    columns: ["measured_on", "measured_at", "weight_g", "measurements_mm", "body_fat_permille", "note"],
    placeholder: { measured_on: "1970-01-01", measured_at: "1970-01-01T00:00:00.000Z", weight_g: null, measurements_mm: {}, body_fat_permille: null, note: null },
  },
};

/** جدول غير معروف للمحرك: يتقدم به مؤشر السحب ولا يُطبَّق شيء. */
const HELD_TABLE = "__held";

export interface EncryptingRpcOptions {
  /** المفتاح المفكوك على هذا الجهاز، أو null إذا لم تُدخل عبارة السر هنا بعد. */
  getKey: () => Promise<CryptoKey | null>;
  /** يُستدعى عندما تُحجز سجلات خاصة (رفعًا أو سحبًا) لغياب المفتاح أو لتعذّر الفك. */
  onHeld?: (direction: "push" | "pull", count: number) => void;
}

const context = (tbl: string, id: unknown): string => `${tbl}:${String(id)}`;

export async function sealRow(key: CryptoKey, tbl: string, row: Row): Promise<Row> {
  const spec = ENCRYPTED_TABLES[tbl];
  const secret: Row = {};
  for (const c of spec.columns) secret[c] = row[c] ?? null;
  const out: Row = { ...row, ...spec.placeholder };
  out.enc = await encryptJson(key, secret, context(tbl, row.id));
  return out;
}

export async function openRow(key: CryptoKey, tbl: string, row: Row): Promise<Row> {
  const spec = ENCRYPTED_TABLES[tbl];
  const secret = (await decryptJson(key, String(row.enc), context(tbl, row.id))) as Row;
  const out: Row = { ...row };
  for (const c of spec.columns) out[c] = secret[c] ?? null;
  delete out.enc;
  return out;
}

interface PushChange {
  tbl: string;
  base: unknown;
  row: Row;
}
interface PushAnswer {
  tbl: string;
  id: string;
  status: string;
  row?: Row | null;
  [k: string]: unknown;
}
interface PullAnswer {
  tbl: string;
  server_rev: number | string;
  row_data: Row;
}
type RpcResult = { data: unknown; error: unknown; status?: number };

export function encryptingRpc(client: RpcClient, options: EncryptingRpcOptions): RpcClient {
  const call = (fn: string, args: Record<string, unknown>): Promise<RpcResult> =>
    Promise.resolve((client.rpc as unknown as (f: string, a: Record<string, unknown>) => PromiseLike<RpcResult>)(fn, args));

  const push = async (args: Record<string, unknown>): Promise<RpcResult> => {
    const changes = (args.p_changes ?? []) as PushChange[];
    const key = changes.some((c) => c.tbl in ENCRYPTED_TABLES) ? await options.getKey() : null;
    // موضع كل سجل مُرسل في الطلب الأصلي؛ المحجوز لا يُرسل.
    const sentIndex: number[] = [];
    const sent: PushChange[] = [];
    for (let i = 0; i < changes.length; i++) {
      const c = changes[i];
      if (!(c.tbl in ENCRYPTED_TABLES)) {
        sent.push(c);
        sentIndex.push(i);
      } else if (key) {
        sent.push({ ...c, row: await sealRow(key, c.tbl, c.row) });
        sentIndex.push(i);
      }
    }
    // رد بلا معرّف مطابق = «لا تأكيد» عند المحرك: السجل يبقى في الصندوق الصادر كما هو.
    const answers: PushAnswer[] = changes.map((c) => ({ tbl: c.tbl, id: "", status: "held" }));
    let held = changes.length - sent.length;
    if (sent.length > 0) {
      const res = await call("sync_push", { ...args, p_changes: sent });
      if (res.error) return res;
      const rows = (res.data ?? []) as PushAnswer[];
      for (let j = 0; j < rows.length && j < sentIndex.length; j++) {
        const r = rows[j];
        if (r.row && r.tbl in ENCRYPTED_TABLES && typeof r.row.enc === "string") {
          try {
            answers[sentIndex[j]] = { ...r, row: await openRow(key as CryptoKey, r.tbl, r.row) };
          } catch {
            held++; // نسخة السيرفر مشفَّرة بمفتاح آخر: لا نحكم على تعارض لا نقدر نقرأه.
          }
        } else {
          answers[sentIndex[j]] = r;
        }
      }
    }
    if (held > 0) options.onHeld?.("push", held);
    return { data: answers, error: null, status: 200 };
  };

  const pull = async (args: Record<string, unknown>): Promise<RpcResult> => {
    const res = await call("sync_pull", args);
    if (res.error) return res;
    const rows = (res.data ?? []) as PullAnswer[];
    if (!rows.some((r) => r.tbl in ENCRYPTED_TABLES)) return res;
    const key = await options.getKey();
    let held = 0;
    const out: PullAnswer[] = [];
    for (const r of rows) {
      if (!(r.tbl in ENCRYPTED_TABLES) || typeof r.row_data?.enc !== "string") {
        out.push(r);
        continue;
      }
      try {
        if (!key) throw new Error("locked");
        out.push({ ...r, row_data: await openRow(key, r.tbl, r.row_data) });
      } catch {
        held++;
        out.push({ tbl: HELD_TABLE, server_rev: r.server_rev, row_data: {} });
      }
    }
    if (held > 0) options.onHeld?.("pull", held);
    return { ...res, data: out };
  };

  const rpc = (fn: string, args: Record<string, unknown> = {}): Promise<RpcResult> => {
    if (fn === "sync_push") return push(args);
    if (fn === "sync_pull") return pull(args);
    return call(fn, args);
  };
  return { rpc } as unknown as RpcClient;
}
