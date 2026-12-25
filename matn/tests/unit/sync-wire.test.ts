import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SYNC_TABLES, type SetLog, type SyncTableName } from "@/lib/domain/types";
import { SupabaseTransport } from "@/lib/sync/supabase-transport";
import { SyncAuthError, SyncNetworkError, type WireRecord } from "@/lib/sync/types";
import { fromServerRow, localTableOf, toServerRow, TABLE_SPECS } from "@/lib/sync/wire";

const meta = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  userId: "11111111-1111-4111-8111-111111111111",
  createdAt: "2026-01-31T18:20:00.000Z",
  updatedAt: "2026-01-31T18:25:00.000Z",
  deviceId: "dev-1",
  rev: 3,
  baseServerRev: 10,
  deletedAt: null,
  sync: "local" as const,
};

const set: SetLog = {
  ...meta,
  sessionId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  exerciseId: "bench-press",
  itemId: null,
  blockId: "b1",
  setIndex: 2,
  kind: "work",
  loadType: "barbell_total",
  weightG: 82500,
  enteredValue: 82.5,
  enteredUnit: "kg",
  reps: 8,
  rir: 1,
  durationSec: null,
  distanceM: null,
  machineLabel: null,
  gymId: null,
  performedAt: "2026-01-31T18:20:00.000Z",
};

describe("wire mapping (local record ↔ server row)", () => {
  it("maps a set to snake_case columns and never sends local-only or server-owned fields", () => {
    const row = toServerRow("sets", set as unknown as WireRecord);
    expect(row).toEqual({
      id: meta.id,
      user_id: meta.userId,
      device_id: "dev-1",
      client_rev: 3,
      created_at: meta.createdAt,
      updated_at: meta.updatedAt,
      deleted_at: null,
      session_id: set.sessionId,
      exercise_id: "bench-press",
      item_id: null,
      block_id: "b1",
      set_index: 2,
      kind: "work",
      load_type: "barbell_total",
      weight_g: 82500,
      entered_value: 82.5,
      entered_unit: "kg",
      reps: 8,
      rir: 1,
      duration_sec: null,
      distance_m: null,
      machine_label: null,
      gym_id: null,
      performed_at: set.performedAt,
      is_pr: null,
    });
    expect(row).not.toHaveProperty("sync");
    expect(row).not.toHaveProperty("server_rev");
    expect(row).not.toHaveProperty("base_server_rev");
  });

  it("reads a Postgres row back to exactly the local record (timestamps normalised, optional nulls dropped)", () => {
    const row: Record<string, unknown> = { ...toServerRow("sets", set as unknown as WireRecord), server_rev: "42", server_updated_at: "2026-01-31T18:25:01+00:00" };
    // بوستجرس يرجّع الوقت بصيغة +00:00 وبدقة الميكروثانية.
    row.performed_at = "2026-01-31T18:20:00+00:00";
    row.created_at = "2026-01-31T21:20:00.000000+03:00";
    const back = fromServerRow("sets", row);
    expect(back).toEqual({ ...set, sync: "synced", baseServerRev: 42 });
    expect(back).not.toHaveProperty("isPR");
  });

  it("round-trips every table, including the generic JSON ones", () => {
    const samples: Record<SyncTableName, Record<string, unknown>> = {
      sessions: { programId: "p", dayId: "d", weekIndex: 1, title: "صدر", startedAt: meta.createdAt, endedAt: null, status: "active", gymId: null, readiness: { sleep: 1, fatigue: 2, soreness: 3 } },
      sets: { ...set, isPR: true },
      setRevisions: { setId: set.id, at: meta.createdAt, before: { reps: 8 }, after: { reps: 9 } },
      bodyMetrics: { date: "2026-01-31", measuredAt: meta.createdAt, weightG: 78000, measurementsMm: { waist: 840 }, bodyFatPermille: null, note: "x" },
      cycleLogs: { date: "2026-01-31", kind: "period_start", flow: 2 },
      gyms: { name: "نادي", unit: "kg", barWeightsG: [20000], platesG: [25000] },
      userPrograms: { program: { id: "x", days: [] }, active: true, startedOn: null, weekOrder: null },
      nutritionLogs: { date: "2026-01-31", loggedAt: meta.createdAt, kind: "water", amount: 500, unit: "ml" },
      readinessLogs: { date: "2026-01-31", readiness: { sleep: 3, fatigue: 3, soreness: 3 }, sessionId: null },
      fitnessTests: { testId: "plank", performedAt: meta.createdAt, value: 90, unit: "s" },
      settings: { unit: "lb", locale: "ar", sex: null, digits: "arab", kgDisplayStep: 0.5, barWeightG: 20000, platesG: [], defaultGymId: null, extra: { a: 1 } },
    };
    for (const table of SYNC_TABLES) {
      const local = { ...samples[table], ...meta, sync: "synced", baseServerRev: 7 } as WireRecord;
      const row = { ...toServerRow(table, local), server_rev: 7 };
      expect(localTableOf(TABLE_SPECS[table].serverTable, row), table).toBe(table);
      expect(fromServerRow(table, row), table).toEqual(local);
    }
    expect(localTableOf("user_records", { kind: "from-a-newer-app" })).toBeNull();
    expect(localTableOf("unknown_table", {})).toBeNull();
  });
});

describe("SupabaseTransport (against a fake rpc client; not a real Supabase project)", () => {
  const client = (handler: (fn: string, args: Record<string, unknown>) => unknown) =>
    ({ rpc: async (fn: string, args: Record<string, unknown>) => handler(fn, args) }) as unknown as Pick<SupabaseClient, "rpc">;

  it("sends sync_push with table names, base revisions and rows; maps every status back", async () => {
    let sent: Record<string, unknown> = {};
    const t = new SupabaseTransport(
      client((fn, args) => {
        sent = { fn, ...args };
        const serverRow = { ...toServerRow("sets", { ...set, reps: 5, rev: 9, deviceId: "dev-2" } as unknown as WireRecord), server_rev: 77 };
        return {
          error: null,
          data: [
            { tbl: "set_logs", id: set.id, status: "ok", server_rev: 55 },
            { tbl: "set_logs", id: "c1", status: "conflict", server_rev: 77, row: { ...serverRow, id: "c1" } },
            { tbl: "user_records", id: "r1", status: "rejected", error: "23514: bad" },
            { tbl: "set_logs", id: "s1", status: "ok", server_rev: 60, current_rev: 77, row: { ...serverRow, id: "s1" } },
          ],
        };
      }),
    );
    const results = await t.push([
      { table: "sets", record: set as unknown as WireRecord, baseServerRev: 10 },
      { table: "sets", record: { ...set, id: "c1" } as unknown as WireRecord, baseServerRev: 3 },
      { table: "gyms", record: { ...meta, id: "r1", name: "x" } as unknown as WireRecord, baseServerRev: null },
      { table: "sets", record: { ...set, id: "s1" } as unknown as WireRecord, baseServerRev: null },
    ]);
    expect(sent.fn).toBe("sync_push");
    const changes = sent.p_changes as { tbl: string; base: number | null; row: Record<string, unknown> }[];
    expect(changes.map((c) => [c.tbl, c.base])).toEqual([["set_logs", 10], ["set_logs", 3], ["user_records", null], ["set_logs", null]]);
    expect(changes[2].row).toMatchObject({ kind: "gyms", data: { name: "x" } });
    expect(results[0]).toEqual({ table: "sets", id: set.id, status: "ok", serverRev: 55 });
    expect(results[1]).toMatchObject({ table: "sets", id: "c1", status: "conflict", serverRev: 77, serverRecord: { reps: 5, rev: 9, deviceId: "dev-2", sync: "synced" } });
    expect(results[2]).toEqual({ table: "gyms", id: "r1", status: "rejected", error: "23514: bad" });
    expect(results[3]).toMatchObject({ status: "ok", serverRev: 60, current: { serverRev: 77, record: { reps: 5 } } });
  });

  it("pull maps rows, advances the cursor and skips record kinds it does not know", async () => {
    const t = new SupabaseTransport(
      client((fn, args) => {
        expect(fn).toBe("sync_pull");
        expect(args).toEqual({ p_since: 40, p_limit: 3 });
        return {
          error: null,
          data: [
            { tbl: "set_logs", server_rev: "41", row_data: { ...toServerRow("sets", set as unknown as WireRecord), server_rev: 41 } },
            { tbl: "user_records", server_rev: 42, row_data: { id: "x", kind: "future-kind", data: {}, server_rev: 42 } },
            { tbl: "user_records", server_rev: 43, row_data: { ...toServerRow("gyms", { ...meta, name: "g" } as unknown as WireRecord), server_rev: 43 } },
          ],
        };
      }),
    );
    const page = await t.pull(40, 3);
    expect(page.cursor).toBe(43);
    expect(page.hasMore).toBe(true);
    expect(page.changes.map((c) => [c.table, c.serverRev])).toEqual([["sets", 41], ["gyms", 43]]);
    expect(page.changes[0].record).toMatchObject({ weightG: 82500, baseServerRev: 41, sync: "synced" });
  });

  it("turns failures into errors the engine understands, so nothing is treated as acknowledged", async () => {
    const expired = new SupabaseTransport(client(() => ({ data: null, error: { message: "JWT expired", code: "PGRST301" }, status: 401 })));
    await expect(expired.push([])).rejects.toBeInstanceOf(SyncAuthError);
    await expect(expired.pull(0)).rejects.toBeInstanceOf(SyncAuthError);
    const down = new SupabaseTransport(client(() => ({ data: null, error: { message: "upstream timeout", code: "" }, status: 504 })));
    await expect(down.push([])).rejects.toBeInstanceOf(SyncNetworkError);
    const offline = new SupabaseTransport(
      client(() => {
        throw new TypeError("Failed to fetch");
      }),
    );
    await expect(offline.pull(0)).rejects.toBeInstanceOf(SyncNetworkError);
  });
});
