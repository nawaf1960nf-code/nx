"use client";

import { useState } from "react";
import { Button, SegmentedControl, useToast } from "@/components/ui";
import { getRepo } from "@/lib/db";
import { activeProgramIds, applyImport, ImportError, MAX_IMPORT_BYTES, parseImportText, planImport, readFileText, repoLookup, type ConflictMode, type ImportErrorCode, type ImportPlan, type ValidBundle } from "@/lib/data-io";
import { SYNC_TABLES, type SyncTableName } from "@/lib/domain/types";
import type { MessageKey } from "@/lib/i18n";
import { Num, useT } from "@/lib/i18n/react";
import { dateForDisplay } from "@/lib/workout/dates";
import { FilePicker } from "./data-screen";

const TABLE: Record<SyncTableName, MessageKey> = {
  sessions: "dataio.table.sessions", sets: "dataio.table.sets", setRevisions: "dataio.table.setRevisions", gyms: "dataio.table.gyms", bodyMetrics: "dataio.table.bodyMetrics",
  cycleLogs: "dataio.table.cycleLogs", userPrograms: "dataio.table.userPrograms", nutritionLogs: "dataio.table.nutritionLogs", readinessLogs: "dataio.table.readinessLogs",
  fitnessTests: "dataio.table.fitnessTests", settings: "dataio.table.settings",
};
const ERROR: Record<ImportErrorCode, MessageKey> = {
  too_large: "dataio.error.too_large", not_json: "dataio.error.not_json", forbidden_key: "dataio.error.forbidden_key", too_deep: "dataio.error.forbidden_key",
  not_export: "dataio.error.not_export", newer_version: "dataio.error.newer_version", invalid_record: "dataio.error.invalid_record", too_many: "dataio.error.too_large",
};

interface Loaded {
  fileName: string;
  bundle: ValidBundle;
  plan: ImportPlan;
}

/** استيراد ملف تصديرنا: فحص صارم ← معاينة (لا تكتب شيئًا) ← تنفيذ. */
export function JsonImport({ userId, onDone }: { userId: string; onDone: () => void }) {
  const { t, date } = useT();
  const toast = useToast();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [mode, setMode] = useState<ConflictMode>("keep_both");
  const [error, setError] = useState<{ code: ImportErrorCode; where: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ added: number; unchanged: number; conflictsKept: number } | null>(null);

  const plan = async (bundle: ValidBundle, m: ConflictMode) => {
    const repo = getRepo();
    return planImport(bundle, userId, repoLookup(repo), m, { activeProgramIds: await activeProgramIds(repo, userId) });
  };

  const onFile = async (file: File) => {
    setError(null);
    setResult(null);
    setLoaded(null);
    setBusy(true);
    try {
      const text = await readFileText(file, MAX_IMPORT_BYTES);
      if (text === null) throw new ImportError("too_large");
      const bundle = parseImportText(text);
      setLoaded({ fileName: file.name, bundle, plan: await plan(bundle, mode) });
    } catch (err) {
      setError(err instanceof ImportError ? { code: err.code, where: err.where } : { code: "not_json", where: "" });
    } finally {
      setBusy(false);
    }
  };

  const changeMode = async (m: ConflictMode) => {
    setMode(m);
    if (loaded) setLoaded({ ...loaded, plan: await plan(loaded.bundle, m) });
  };

  const commit = async () => {
    if (!loaded) return;
    setBusy(true);
    try {
      const out = await applyImport(getRepo(), userId, loaded.bundle, mode, loaded.fileName);
      setResult(out);
      setLoaded(null);
      toast.show({ tone: "success", message: t("dataio.import.done", { n: out.added + out.conflictsKept }) });
      onDone();
    } catch {
      toast.show({ tone: "danger", message: t("dataio.import.failed") });
    } finally {
      setBusy(false);
    }
  };

  const p = loaded?.plan;
  const willAdd = p ? SYNC_TABLES.reduce((s, n) => s + p.tables[n].add + (mode === "keep_both" ? p.tables[n].conflict : 0), 0) : 0;
  const rows = p ? SYNC_TABLES.filter((n) => p.tables[n].add + p.tables[n].same + p.tables[n].conflict > 0) : [];

  return (
    <div className="flex flex-col gap-3">
      {!loaded && (
        <div>
          <FilePicker label={t("dataio.json.pick")} accept="application/json,.json" onFile={(f) => void onFile(f)} testId="import-json-file" />
        </div>
      )}
      {error && (
        <p role="alert" className="text-danger" data-testid="import-json-error" data-code={error.code}>
          {t(ERROR[error.code])}
          {error.where && (
            <>
              {" "}
              <bdi dir="ltr" className="text-sm">({error.where})</bdi>
            </>
          )}
        </p>
      )}
      {result && (
        <p className="text-success" data-testid="import-json-result" data-added={result.added} data-conflicts={result.conflictsKept} data-unchanged={result.unchanged}>
          {t("dataio.import.summary", { added: result.added, same: result.unchanged, both: result.conflictsKept })}
        </p>
      )}
      {loaded && p && (
        <div className="rounded-xl border border-border-strong p-4" data-testid="import-json-preview" data-total={p.total} data-will-add={willAdd}>
          <h3 className="font-display font-bold">{t("dataio.preview.title")}</h3>
          <p className="mt-0.5 text-sm text-muted">
            <bdi className="break-all">{loaded.fileName}</bdi> · {t("dataio.preview.exported")} {date(new Date(p.exportedAt), { day: "numeric", month: "short", year: "numeric" })}
          </p>
          {p.dateRange && (
            <p className="mt-2" data-testid="import-json-range" data-from={p.dateRange.from} data-to={p.dateRange.to}>
              {t("dataio.preview.range")} {date(dateForDisplay(p.dateRange.from), { day: "numeric", month: "short", year: "numeric" })} – {date(dateForDisplay(p.dateRange.to), { day: "numeric", month: "short", year: "numeric" })}
            </p>
          )}
          {rows.length === 0 ? (
            <p className="mt-2 text-muted">{t("dataio.preview.emptyFile")}</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-start">
                <thead>
                  <tr className="text-sm text-muted">
                    <th scope="col" className="py-1 pe-3 text-start font-medium">{t("dataio.preview.type")}</th>
                    <th scope="col" className="px-2 py-1 text-end font-medium">{t("dataio.preview.new")}</th>
                    <th scope="col" className="px-2 py-1 text-end font-medium">{t("dataio.preview.same")}</th>
                    <th scope="col" className="py-1 ps-2 text-end font-medium">{t("dataio.preview.conflict")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((n) => (
                    <tr key={n} className="border-t border-border" data-testid="import-json-row" data-table={n} data-add={p.tables[n].add} data-same={p.tables[n].same} data-conflict={p.tables[n].conflict}>
                      <th scope="row" className="py-1.5 pe-3 text-start font-medium">{t(TABLE[n])}</th>
                      <td className="px-2 py-1.5 text-end"><Num value={p.tables[n].add} /></td>
                      <td className="px-2 py-1.5 text-end"><Num value={p.tables[n].same} /></td>
                      <td className="py-1.5 ps-2 text-end"><Num value={p.tables[n].conflict} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <ul className="mt-3 flex list-disc flex-col gap-1 ps-5 text-sm text-muted">
            <li>{t("dataio.preview.owner")}</li>
            {p.foreign && <li data-testid="import-json-foreign">{t("dataio.preview.foreign")}</li>}
            {p.settingsSkipped && <li>{t("dataio.preview.settingsSkipped")}</li>}
            {p.programsDeactivated > 0 && <li>{t("dataio.preview.programs")}</li>}
          </ul>
          {p.conflicts.length > 0 && (
            <div className="mt-3 rounded-lg bg-sunken p-3" data-testid="import-json-conflicts" data-count={p.conflicts.length}>
              <p className="font-medium">{t("dataio.conflicts.title", { n: p.conflicts.length })}</p>
              <p className="mt-0.5 text-sm text-muted">{t("dataio.conflicts.body")}</p>
              <ul className="mt-2 flex flex-col gap-0.5 text-sm">
                {p.conflicts.slice(0, 8).map((c) => (
                  <li key={`${c.table}:${c.id}`}>
                    {t(TABLE[c.table])} · {date(new Date(c.at), { day: "numeric", month: "short", year: "numeric" })}
                    {c.reason === "owner_other" && <> · {t("dataio.conflicts.otherOwner")}</>}
                  </li>
                ))}
                {p.conflicts.length > 8 && <li className="text-muted">{t("dataio.conflicts.more", { n: p.conflicts.length - 8 })}</li>}
              </ul>
              <SegmentedControl<ConflictMode>
                label={t("dataio.conflicts.choice")}
                value={mode}
                onChange={(m) => void changeMode(m)}
                className="mt-3"
                options={[
                  { value: "keep_both", label: t("dataio.conflicts.both") },
                  { value: "keep_mine", label: t("dataio.conflicts.mine") },
                ]}
              />
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {willAdd > 0 ? (
              <Button size="lg" loading={busy} onClick={() => void commit()} data-testid="import-json-commit">
                {t("dataio.import.commit", { n: willAdd })}
              </Button>
            ) : (
              <p className="font-medium" data-testid="import-json-nothing">{t("dataio.preview.nothing")}</p>
            )}
            <Button variant="ghost" size="lg" onClick={() => setLoaded(null)} data-testid="import-json-cancel">
              {t("action.cancel")}
            </Button>
          </div>
          <p className="mt-2 text-sm text-muted">{t("dataio.import.safety")}</p>
        </div>
      )}
    </div>
  );
}
