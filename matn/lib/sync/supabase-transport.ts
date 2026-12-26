import type { SupabaseClient } from "@supabase/supabase-js";
import {
  SyncAuthError,
  SyncNetworkError,
  type PullResult,
  type PushItem,
  type PushResult,
  type SyncTransport,
} from "./types";
import { fromServerRow, localTableOf, toServerRow, TABLE_SPECS, type ServerRow } from "./wire";

/**
 * النقل إلى سوبابيس عبر دالتين في القاعدة: `sync_push` و`sync_pull`
 * (supabase/migrations/20261225000200_sync.sql). منطق عدم التكرار وكشف التعارض كله داخل القاعدة.
 *
 * ⚠ لم يُجرَّب على مشروع سوبابيس حقيقي (لا يوجد مشروع بعد، والموقع محجوب من بيئة البناء).
 * المجرَّب فعلًا: نفس الدالتين على PostgreSQL 16 محلي عبر `pg` (tests/rls)، وتحويل الحقول في wire.ts.
 * غير المجرَّب: طبقة supabase-js/PostgREST نفسها (شكل الأخطاء، انتهاء الجلسة، حدود حجم الطلب).
 */

interface RpcPushRow {
  tbl: string;
  id: string;
  status: "ok" | "conflict" | "rejected";
  server_rev?: number | string | null;
  current_rev?: number | string | null;
  row?: ServerRow | null;
  error?: string | null;
}

interface RpcPullRow {
  tbl: string;
  server_rev: number | string;
  row_data: ServerRow;
}

interface RpcError {
  message: string;
  code?: string;
  status?: number;
}

type RpcClient = Pick<SupabaseClient, "rpc">;

function fail(error: RpcError, status?: number): never {
  const code = error.code ?? "";
  const http = status ?? error.status ?? 0;
  // PGRST301/PGRST303 = رمز الدخول منتهٍ أو غير صالح، 28000 = الدالة رفضت لعدم وجود مستخدم.
  if (http === 401 || http === 403 || code === "PGRST301" || code === "PGRST303" || code === "28000") {
    throw new SyncAuthError(error.message);
  }
  throw new SyncNetworkError(`${code || http || "error"}: ${error.message}`);
}

export class SupabaseTransport implements SyncTransport {
  constructor(private readonly client: RpcClient) {}

  async push(batch: PushItem[]): Promise<PushResult[]> {
    const changes = batch.map((item) => ({
      tbl: TABLE_SPECS[item.table].serverTable,
      base: item.baseServerRev,
      row: toServerRow(item.table, item.record),
    }));
    let res: { data: unknown; error: RpcError | null; status?: number };
    try {
      res = await this.client.rpc("sync_push", { p_changes: changes });
    } catch (err) {
      throw new SyncNetworkError(err instanceof Error ? err.message : "fetch failed");
    }
    if (res.error) fail(res.error, res.status);
    const rows = (res.data ?? []) as RpcPushRow[];
    const results: PushResult[] = [];
    // الردود بنفس ترتيب الطلب؛ نعتمد على الترتيب لأن user_records يجمع عدة جداول محلية.
    rows.forEach((r, i) => {
      const item = batch[i];
      if (!item || item.record.id !== r.id) return;
      const table = item.table;
      if (r.status === "ok") {
        const result: PushResult = { table, id: r.id, status: "ok", serverRev: Number(r.server_rev) };
        if (r.row && r.current_rev !== null && r.current_rev !== undefined) {
          result.current = { record: fromServerRow(table, r.row), serverRev: Number(r.current_rev) };
        }
        results.push(result);
      } else if (r.status === "conflict" && r.row) {
        results.push({ table, id: r.id, status: "conflict", serverRev: Number(r.server_rev), serverRecord: fromServerRow(table, r.row) });
      } else {
        results.push({ table, id: r.id, status: "rejected", error: r.error ?? "rejected" });
      }
    });
    return results;
  }

  async pull(since: number, limit = 500): Promise<PullResult> {
    let res: { data: unknown; error: RpcError | null; status?: number };
    try {
      res = await this.client.rpc("sync_pull", { p_since: since, p_limit: limit });
    } catch (err) {
      throw new SyncNetworkError(err instanceof Error ? err.message : "fetch failed");
    }
    if (res.error) fail(res.error, res.status);
    const rows = (res.data ?? []) as RpcPullRow[];
    let cursor = since;
    const changes: PullResult["changes"] = [];
    for (const r of rows) {
      const serverRev = Number(r.server_rev);
      if (serverRev > cursor) cursor = serverRev;
      const table = localTableOf(r.tbl, r.row_data);
      if (!table) continue; // نوع سجل لا تعرفه هذه النسخة من التطبيق: يُتجاوز ولا يُفسد شيئًا
      changes.push({ table, record: fromServerRow(table, r.row_data), serverRev });
    }
    return { changes, cursor, hasMore: rows.length >= limit };
  }
}
