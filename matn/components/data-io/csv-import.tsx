"use client";

import { useId, useMemo, useState } from "react";
import { useLibrary } from "@/components/coach/hooks";
import { Button, Input, SegmentedControl, Toggle, useToast } from "@/components/ui";
import { getRepo } from "@/lib/db";
import { commitCsv, CSV_FIELDS, CSV_LIMITS, CsvError, detectDateOrder, dryRunCsv, parseCsv, readFileText, suggestMapping, type ColumnMapping, type CsvErrorCode, type CsvField, type DateOrder, type RowProblem } from "@/lib/data-io";
import type { Unit } from "@/lib/domain/types";
import type { MessageKey } from "@/lib/i18n";
import { Num, useT } from "@/lib/i18n/react";
import { useUnit } from "@/lib/session/settings";
import { dateForDisplay } from "@/lib/workout/dates";
import { FilePicker } from "./data-screen";

const FIELD: Record<CsvField, MessageKey> = { date: "dataio.col.date", exercise: "dataio.col.exercise", weight: "dataio.col.weight", unit: "dataio.col.unit", reps: "dataio.col.reps" };
const PROBLEM: Record<RowProblem, MessageKey> = {
  date: "dataio.csv.problem.date", exercise_empty: "dataio.csv.problem.exercise_empty", exercise_unmatched: "dataio.csv.problem.exercise_unmatched",
  weight: "dataio.csv.problem.weight", reps: "dataio.csv.problem.reps", unit: "dataio.csv.problem.unit",
};
const ERROR: Record<CsvErrorCode, MessageKey> = {
  too_large: "dataio.csv.error.too_large", too_many_rows: "dataio.csv.error.too_large", too_many_columns: "dataio.csv.error.columns",
  unterminated_quote: "dataio.csv.error.quote", empty: "dataio.csv.error.empty", binary: "dataio.csv.error.binary",
};
const SELECT = "min-h-touch w-full min-w-0 max-w-full rounded-md border border-border-strong bg-surface px-3 text-base text-fg transition-ui hover:border-fg";

interface Loaded {
  fileName: string;
  rows: string[][];
}

function Unmatched({ name, count, value, onChange }: { name: string; count: number; value: string; onChange: (id: string) => void }) {
  const { t, pick } = useT();
  const library = useLibrary();
  const [query, setQuery] = useState(name);
  const id = useId();
  const options = useMemo(() => (library ? library.search(query).slice(0, 12) : []), [library, query]);
  const chosen = value ? library?.get(value) : undefined;
  return (
    <li className="rounded-lg bg-sunken p-3" data-testid="csv-unmatched" data-name={name}>
      <p className="font-medium">
        <bdi className="break-all">{name}</bdi> · {t("dataio.csv.rows", { n: count })}
      </p>
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Input label={t("dataio.csv.unmatched.search")} value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" className="min-w-0" data-testid="csv-unmatched-search" />
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor={id} className="text-sm font-medium">{t("dataio.csv.unmatched.choose")}</label>
          <select id={id} className={SELECT} value={value} onChange={(e) => onChange(e.target.value)} data-testid="csv-unmatched-select">
            <option value="">{t("dataio.csv.unmatched.skip")}</option>
            {chosen && !options.some((o) => o.id === chosen.id) && <option value={chosen.id}>{pick(chosen.name)}</option>}
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {pick(o.name)}
              </option>
            ))}
          </select>
        </div>
      </div>
    </li>
  );
}

/** استيراد CSV عام للتمارين: ربط الأعمدة ← ملخص تجريبي (لا يكتب شيئًا) ← تنفيذ. */
export function CsvImport({ userId, onDone }: { userId: string; onDone: () => void }) {
  const { t, date } = useT();
  const toast = useToast();
  const library = useLibrary();
  const settingsUnit = useUnit();
  const baseId = useId();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<{ code: CsvErrorCode; line?: number } | null>(null);
  const [hasHeader, setHasHeader] = useState(true);
  const [mapping, setMapping] = useState<ColumnMapping>({ date: null, exercise: null, weight: null, unit: null, reps: null });
  const [order, setOrder] = useState<DateOrder | null>(null);
  const [unit, setUnit] = useState<Unit>(settingsUnit);
  const [manual, setManual] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ sessions: number; sets: number } | null>(null);

  const onFile = async (file: File) => {
    setError(null);
    setResult(null);
    setLoaded(null);
    try {
      const text = await readFileText(file, CSV_LIMITS.maxBytes);
      if (text === null) throw new CsvError("too_large");
      const { rows } = parseCsv(text);
      const guess = suggestMapping(rows[0]);
      const withHeader = Object.values(guess).some((v) => v !== null);
      setHasHeader(withHeader);
      setMapping(withHeader ? guess : { date: null, exercise: null, weight: null, unit: null, reps: null });
      const dateCol = withHeader ? guess.date : null;
      setOrder(dateCol === null ? null : detectDateOrder(rows.slice(1, 200).map((r) => r[dateCol] ?? "")));
      setManual({});
      setUnit(settingsUnit);
      setLoaded({ fileName: file.name, rows });
    } catch (err) {
      setError(err instanceof CsvError ? { code: err.code, line: err.line } : { code: "binary" });
    }
  };

  const columns = useMemo(() => {
    if (!loaded) return [];
    const width = Math.max(...loaded.rows.slice(0, 50).map((r) => r.length));
    return Array.from({ length: width }, (_, i) => ({ index: i, header: hasHeader ? (loaded.rows[0][i] ?? "") : "", sample: loaded.rows[hasHeader ? 1 : 0]?.[i] ?? "" }));
  }, [loaded, hasHeader]);

  const setField = (field: CsvField, value: string) => {
    const next = { ...mapping, [field]: value === "" ? null : Number(value) };
    setMapping(next);
    if (field === "date" && loaded && next.date !== null) {
      const col = next.date;
      setOrder(detectDateOrder(loaded.rows.slice(hasHeader ? 1 : 0, 200).map((r) => r[col] ?? "")));
    }
  };

  const ready = loaded !== null && library !== null && mapping.date !== null && mapping.exercise !== null && mapping.reps !== null && order !== null;
  const dry = useMemo(
    () => (ready && loaded && library && order ? dryRunCsv(loaded.rows, library, { mapping, dateOrder: order, defaultUnit: unit, hasHeader, manual }) : null),
    [ready, loaded, library, mapping, order, unit, hasHeader, manual],
  );
  const problems = useMemo(() => {
    const map = new Map<RowProblem, number[]>();
    for (const s of dry?.skipped ?? []) map.set(s.problem, [...(map.get(s.problem) ?? []), s.line]);
    return [...map.entries()];
  }, [dry]);

  const commit = async () => {
    if (!dry || !loaded || !library) return;
    setBusy(true);
    try {
      const out = await commitCsv(getRepo(), userId, dry, library, { title: t("dataio.csv.sessionTitle"), fileName: loaded.fileName });
      setResult(out);
      setLoaded(null);
      toast.show({ tone: "success", message: t("dataio.csv.done", { sets: out.sets, sessions: out.sessions }) });
      onDone();
    } catch {
      toast.show({ tone: "danger", message: t("dataio.import.failed") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {!loaded && (
        <div>
          <FilePicker label={t("dataio.csv.pick")} accept="text/csv,.csv,.tsv,.txt" onFile={(f) => void onFile(f)} testId="import-csv-file" />
        </div>
      )}
      {error && (
        <p role="alert" className="text-danger" data-testid="import-csv-error" data-code={error.code}>
          {t(ERROR[error.code])}
          {error.line !== undefined && <> {t("dataio.csv.line", { n: error.line })}</>}
        </p>
      )}
      {result && (
        <p className="text-success" data-testid="import-csv-result" data-sets={result.sets} data-sessions={result.sessions}>
          {t("dataio.csv.done", { sets: result.sets, sessions: result.sessions })}
        </p>
      )}
      {loaded && (
        <div className="rounded-xl border border-border-strong p-4" data-testid="import-csv-panel">
          <h3 className="font-display font-bold">{t("dataio.csv.map.title")}</h3>
          <p className="mt-0.5 text-sm text-muted">
            <bdi className="break-all">{loaded.fileName}</bdi> · {t("dataio.csv.rows", { n: loaded.rows.length - (hasHeader ? 1 : 0) })}
          </p>
          <Toggle label={t("dataio.csv.header")} checked={hasHeader} onChange={setHasHeader} className="mt-3" />
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {CSV_FIELDS.map((field) => (
              <div key={field} className="flex min-w-0 flex-col gap-1.5">
                <label htmlFor={`${baseId}-${field}`} className="text-sm font-medium">
                  {t(FIELD[field])}
                  {(field === "weight" || field === "unit") && <span className="font-normal text-muted"> · {t("dataio.csv.optional")}</span>}
                </label>
                <select id={`${baseId}-${field}`} className={SELECT} value={mapping[field] ?? ""} onChange={(e) => setField(field, e.target.value)} data-testid={`csv-map-${field}`}>
                  <option value="">{t("dataio.csv.map.none")}</option>
                  {columns.map((c) => (
                    <option key={c.index} value={c.index}>
                      {c.header ? c.header : t("dataio.csv.map.column", { n: c.index + 1 })}
                      {c.sample ? ` (${c.sample.slice(0, 24)})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <SegmentedControl<DateOrder>
                label={t("dataio.csv.dateOrder")}
                value={order}
                onChange={setOrder}
                options={[
                  { value: "ymd", label: t("dataio.csv.dateOrder.ymd") },
                  { value: "dmy", label: t("dataio.csv.dateOrder.dmy") },
                  { value: "mdy", label: t("dataio.csv.dateOrder.mdy") },
                ]}
              />
              <p className="mt-1 text-sm text-muted">{t(order === null ? "dataio.csv.dateOrder.pick" : "dataio.csv.dateOrder.hint")}</p>
            </div>
            <div>
              <SegmentedControl<Unit>
                label={t("dataio.csv.defaultUnit")}
                value={unit}
                onChange={setUnit}
                options={[
                  { value: "kg", label: t("settings.units.kg") },
                  { value: "lb", label: t("settings.units.lb") },
                ]}
              />
              <p className="mt-1 text-sm text-muted">{t("dataio.csv.defaultUnit.hint")}</p>
            </div>
          </div>

          {!ready && <p className="mt-4 text-muted" data-testid="csv-not-ready">{t(library === null ? "dataio.csv.loadingLibrary" : "dataio.csv.map.needed")}</p>}

          {dry && (
            <div className="mt-4 border-t border-border pt-4" data-testid="csv-dry" data-valid={dry.rows.length} data-skipped={dry.skipped.length} data-sessions={dry.sessions}>
              <h3 className="font-display font-bold">{t("dataio.csv.dry.title")}</h3>
              <p className="mt-1">
                {t("dataio.csv.dry.valid", { sets: dry.rows.length, sessions: dry.sessions })}
                {dry.dateRange && (
                  <>
                    {" · "}
                    {date(dateForDisplay(dry.dateRange.from), { day: "numeric", month: "short", year: "numeric" })} – {date(dateForDisplay(dry.dateRange.to), { day: "numeric", month: "short", year: "numeric" })}
                  </>
                )}
              </p>
              {problems.length > 0 && (
                <div className="mt-2" data-testid="csv-skipped">
                  <p className="font-medium">{t("dataio.csv.dry.skipped", { n: dry.skipped.length })}</p>
                  <ul className="mt-1 flex list-disc flex-col gap-0.5 ps-5 text-sm text-muted">
                    {problems.map(([problem, lines]) => (
                      <li key={problem} data-testid="csv-problem" data-problem={problem} data-count={lines.length}>
                        {t(PROBLEM[problem])}: <Num value={lines.length} /> · {t("dataio.csv.lines")}{" "}
                        <bdi dir="ltr">{lines.slice(0, 8).join(", ")}{lines.length > 8 ? "…" : ""}</bdi>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {dry.unmatched.length > 0 && (
                <div className="mt-3">
                  <p className="font-medium">{t("dataio.csv.unmatched.title", { n: dry.unmatched.length })}</p>
                  <p className="mt-0.5 text-sm text-muted">{t("dataio.csv.unmatched.body")}</p>
                  <ul className="mt-2 flex flex-col gap-2">
                    {dry.unmatched.slice(0, 30).map((u) => (
                      <Unmatched key={u.name} name={u.name} count={u.rows} value={manual[u.name] ?? ""} onChange={(id) => setManual((m) => ({ ...m, [u.name]: id }))} />
                    ))}
                  </ul>
                  {dry.unmatched.length > 30 && <p className="mt-2 text-sm text-muted">{t("dataio.csv.unmatched.more", { n: dry.unmatched.length - 30 })}</p>}
                </div>
              )}
              {Object.entries(manual).filter(([, v]) => v !== "").length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-x-3">
                  <p className="text-sm text-muted" data-testid="csv-manual-count">{t("dataio.csv.manual", { n: Object.values(manual).filter((v) => v !== "").length })}</p>
                  <Button variant="ghost" size="md" onClick={() => setManual({})} data-testid="csv-manual-reset">
                    {t("dataio.csv.manual.reset")}
                  </Button>
                </div>
              )}
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            {dry && dry.rows.length > 0 && (
              <Button size="lg" loading={busy} onClick={() => void commit()} data-testid="import-csv-commit">
                {t("dataio.csv.commit", { n: dry.rows.length })}
              </Button>
            )}
            <Button variant="ghost" size="lg" onClick={() => setLoaded(null)} data-testid="import-csv-cancel">
              {t("action.cancel")}
            </Button>
          </div>
          <p className="mt-2 text-sm text-muted">{t("dataio.csv.safety")}</p>
        </div>
      )}
    </div>
  );
}
