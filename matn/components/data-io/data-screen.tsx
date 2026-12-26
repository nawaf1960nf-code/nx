"use client";

import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { ChevronLeft, ChevronRight, Download, FileUp, RotateCcw, Save } from "lucide-react";
import { useId, useRef, useState, type ReactNode } from "react";
import { useLibrary } from "@/components/coach/hooks";
import { PageHeader } from "@/components/shell/page-header";
import { Button, Dialog, useToast } from "@/components/ui";
import { getRepo } from "@/lib/db";
import { getLastImport, undoLastImport, workoutsCsv, WORKOUT_CSV_COLUMNS, downloadText, type WorkoutCsvColumn } from "@/lib/data-io";
import type { BackupSnapshot } from "@/lib/domain/types";
import type { MessageKey } from "@/lib/i18n";
import { Num, useT } from "@/lib/i18n/react";
import { useUnit } from "@/lib/session/settings";
import { useUserId } from "@/lib/session/user";
import { localDate } from "@/lib/workout/dates";
import { CsvImport } from "./csv-import";
import { JsonImport } from "./json-import";

export function Section({ id, title, hint, children }: { id: string; title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-title`} className="border-t border-border py-6 first:border-t-0 first:pt-0" data-section={id}>
      <h2 id={`${id}-title`} className="font-display text-lg font-bold">
        {title}
      </h2>
      {hint && <p className="mt-0.5 text-sm text-muted">{hint}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** زر اختيار ملف: حقل الملف الأصلي مخفي بصريًا ويفتحه زر بحجم لمس كامل. */
export function FilePicker({ label, accept, onFile, testId }: { label: string; accept: string; onFile: (file: File) => void; testId: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const id = useId();
  return (
    <>
      <input
        ref={ref}
        id={id}
        type="file"
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-testid={testId}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ""; // نفس الملف يُختار مرة ثانية
          if (file) onFile(file);
        }}
      />
      <Button variant="secondary" size="lg" iconStart={<FileUp />} onClick={() => ref.current?.click()} data-testid={`${testId}-button`}>
        {label}
      </Button>
    </>
  );
}

const HEADER: Record<WorkoutCsvColumn, MessageKey> = {
  date: "dataio.col.date", time: "dataio.col.time", session: "dataio.col.session", exercise: "dataio.col.exercise", exerciseId: "dataio.col.exerciseId", set: "dataio.col.set",
  kind: "dataio.col.kind", weight: "dataio.col.weight", unit: "dataio.col.unit", reps: "dataio.col.reps", rir: "dataio.col.rir", durationSec: "dataio.col.durationSec",
  distanceM: "dataio.col.distanceM", weightGrams: "dataio.col.weightGrams",
};
const REASON: Record<BackupSnapshot["reason"], MessageKey> = { daily: "dataio.backup.reason.daily", manual: "dataio.backup.reason.manual", "pre-restore": "dataio.backup.reason.preRestore", "pre-migration": "dataio.backup.reason.preMigration" };

function ExportSection({ userId }: { userId: string }) {
  const { t, pick } = useT();
  const toast = useToast();
  const unit = useUnit();
  const library = useLibrary();
  const [busy, setBusy] = useState<"json" | "csv" | null>(null);

  const run = async (kind: "json" | "csv") => {
    setBusy(kind);
    try {
      const repo = getRepo();
      const stamp = localDate();
      if (kind === "json") {
        downloadText(`matn-export-${stamp}.json`, JSON.stringify(await repo.exportData(userId)), "application/json");
      } else {
        const [sessions, sets] = await Promise.all([repo.listRecords("sessions", userId), repo.listRecords("sets", userId)]);
        const csv = workoutsCsv({
          sessions,
          sets,
          unit,
          headers: Object.fromEntries(WORKOUT_CSV_COLUMNS.map((c) => [c, t(HEADER[c])])) as Record<WorkoutCsvColumn, string>,
          exerciseName: (id) => {
            const entry = library?.get(id);
            return entry ? pick(entry.name) : id;
          },
          kindLabel: (k) => t(k === "warmup" ? "dataio.kind.warmup" : "dataio.kind.work"),
          localParts: (at) => {
            const d = new Date(at);
            return [localDate(d), `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`];
          },
        });
        downloadText(`matn-workouts-${stamp}.csv`, csv, "text/csv;charset=utf-8");
      }
      toast.show({ tone: "success", message: t("dataio.export.done") });
    } catch {
      toast.show({ tone: "danger", message: t("dataio.export.failed") });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Section id="export" title={t("dataio.export.title")} hint={t("dataio.export.hint")}>
      <div className="flex flex-wrap gap-2">
        <Button size="lg" iconStart={<Download />} loading={busy === "json"} onClick={() => void run("json")} data-testid="export-json">
          {t("dataio.export.json")}
        </Button>
        {/* أسماء التمارين من المكتبة: الزر يظهر بعد تحميلها حتى لا يخرج ملف بمعرّفات بدل الأسماء. */}
        {library && (
          <Button variant="secondary" size="lg" iconStart={<Download />} loading={busy === "csv"} onClick={() => void run("csv")} data-testid="export-csv">
            {t("dataio.export.csv")}
          </Button>
        )}
      </div>
      <p className="mt-3 text-sm text-muted">{t("dataio.export.private")}</p>
    </Section>
  );
}

function UndoSection({ userId, version, onChange }: { userId: string; version: number; onChange: () => void }) {
  const { t, date } = useT();
  const toast = useToast();
  const last = useLiveQuery(() => getLastImport(getRepo(), userId), [userId, version], undefined);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!last || last.undoneAt) return null;

  const undo = async () => {
    setBusy(true);
    try {
      const removed = await undoLastImport(getRepo(), userId);
      toast.show({ tone: "success", message: t("dataio.undo.done", { n: removed }) });
      onChange();
    } catch {
      toast.show({ tone: "danger", message: t("dataio.import.failed") });
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  };

  return (
    <Section id="undo" title={t("dataio.undo.title")}>
      <p data-testid="last-import" data-count={last.count}>
        {t(last.source === "csv" ? "dataio.undo.last.csv" : "dataio.undo.last.json", { n: last.count })} · {date(new Date(last.at), { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}
        {last.fileName && (
          <>
            {" · "}
            <bdi className="break-all">{last.fileName}</bdi>
          </>
        )}
      </p>
      <Button variant="secondary" size="lg" iconStart={<RotateCcw />} className="mt-3" onClick={() => setConfirm(true)} data-testid="undo-import">
        {t("dataio.undo.action")}
      </Button>
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={t("dataio.undo.confirm.title")}
        description={t("dataio.undo.confirm.body")}
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              {t("action.cancel")}
            </Button>
            <Button variant="danger" loading={busy} onClick={() => void undo()} data-testid="undo-import-confirm">
              {t("dataio.undo.action")}
            </Button>
          </>
        }
      />
    </Section>
  );
}

function BackupsSection({ userId, version, onChange }: { userId: string; version: number; onChange: () => void }) {
  const { t, date } = useT();
  const toast = useToast();
  const backups = useLiveQuery(() => getRepo().listBackups(userId), [userId, version], undefined);
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState<string | null>(null);

  const create = async () => {
    setBusy(true);
    try {
      await getRepo().createBackup(userId, "manual", 3);
      toast.show({ tone: "success", message: t("dataio.backup.created") });
      onChange();
    } catch {
      toast.show({ tone: "danger", message: t("dataio.backup.failed") });
    } finally {
      setBusy(false);
    }
  };
  const restore = async () => {
    if (!target) return;
    setBusy(true);
    try {
      const res = await getRepo().restoreBackup(target);
      toast.show({ tone: "success", message: t("dataio.backup.restored", { n: res.added + res.updated }) });
      onChange();
    } catch {
      toast.show({ tone: "danger", message: t("dataio.backup.failed") });
    } finally {
      setBusy(false);
      setTarget(null);
    }
  };

  return (
    <Section id="backups" title={t("dataio.backup.title")} hint={t("dataio.backup.hint")}>
      {backups && backups.length > 0 ? (
        <ul className="flex flex-col divide-y divide-border" data-testid="backup-list">
          {backups.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2" data-testid="backup-row" data-reason={b.reason} data-count={b.recordCount}>
              <span className="min-w-0">
                <span className="block font-medium">{date(new Date(b.createdAt), { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}</span>
                <span className="block text-sm text-muted">
                  {t(REASON[b.reason])} · {t("dataio.records", { n: b.recordCount })}
                </span>
              </span>
              <Button variant="secondary" size="md" onClick={() => setTarget(b.id)} data-testid="backup-restore">
                {t("dataio.backup.restore")}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        backups && <p className="text-muted" data-testid="backup-empty">{t("dataio.backup.empty")}</p>
      )}
      <Button variant="secondary" size="lg" iconStart={<Save />} className="mt-3" loading={busy && !target} onClick={() => void create()} data-testid="backup-create">
        {t("dataio.backup.create")}
      </Button>
      <Dialog
        open={target !== null}
        onClose={() => setTarget(null)}
        title={t("dataio.backup.confirm.title")}
        description={t("dataio.backup.confirm.body")}
        actions={
          <>
            <Button variant="secondary" onClick={() => setTarget(null)}>
              {t("action.cancel")}
            </Button>
            <Button loading={busy} onClick={() => void restore()} data-testid="backup-restore-confirm">
              {t("dataio.backup.restore")}
            </Button>
          </>
        }
      />
    </Section>
  );
}

export function DataScreen() {
  const { t, dir } = useT();
  const userId = useUserId();
  const [version, setVersion] = useState(0);
  const bump = () => setVersion((v) => v + 1);
  const Back = dir === "rtl" ? ChevronRight : ChevronLeft;

  return (
    <div className="max-w-2xl" data-testid="data-screen">
      <Link href="/settings" className="mb-2 inline-flex min-h-touch items-center gap-1 text-muted hover:text-fg">
        <Back className="size-5" aria-hidden="true" />
        {t("settings.title")}
      </Link>
      <PageHeader title={t("dataio.title")}>
        <p className="mt-1 text-muted">{t("dataio.intro")}</p>
      </PageHeader>
      <ExportSection userId={userId} />
      <Section id="import-json" title={t("dataio.json.title")} hint={<>{t("dataio.json.hint")} <Num value={20} /> MB.</>}>
        <JsonImport userId={userId} onDone={bump} />
      </Section>
      <Section id="import-csv" title={t("dataio.csv.title")} hint={t("dataio.csv.hint")}>
        <CsvImport userId={userId} onDone={bump} />
      </Section>
      <UndoSection userId={userId} version={version} onChange={bump} />
      <BackupsSection userId={userId} version={version} onChange={bump} />
    </div>
  );
}
