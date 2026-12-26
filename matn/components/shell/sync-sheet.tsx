"use client";

import { CloudCheck, Smartphone, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Button, Sheet, Surface, useToast } from "@/components/ui";
import { getRepo } from "@/lib/db";
import { useConflicts } from "@/lib/db/hooks";
import type { ConflictRecord, SyncStatus, SyncTableName, Unit } from "@/lib/domain/types";
import type { MessageKey } from "@/lib/i18n";
import { Ltr, Num, useT } from "@/lib/i18n/react";
import { useUnit } from "@/lib/session/settings";
import { useUserId } from "@/lib/session/user";
import { formatWeight } from "@/lib/units";

const META_FIELDS = new Set(["id", "userId", "createdAt", "updatedAt", "deviceId", "rev", "baseServerRev", "sync", "deletedAt"]);

const FIELD_LABEL: Record<string, MessageKey> = {
  weightG: "conflict.field.weightG",
  reps: "conflict.field.reps",
  rir: "conflict.field.rir",
  durationSec: "conflict.field.durationSec",
  distanceM: "conflict.field.distanceM",
  exerciseId: "conflict.field.exerciseId",
  kind: "conflict.field.kind",
  note: "conflict.field.note",
  title: "conflict.field.title",
  name: "conflict.field.name",
  status: "conflict.field.status",
  date: "conflict.field.date",
  unit: "conflict.field.unit",
  amount: "conflict.field.amount",
  value: "conflict.field.value",
};

const ENTERED_FIELDS = new Set(["enteredValue", "enteredUnit"]);

type AnyVersion = ConflictRecord["local"];

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/** الحقول التي تختلف بين النسختين (بدون حقول المزامنة الداخلية). */
export function conflictDiffFields(local: AnyVersion, server: AnyVersion): string[] {
  const keys = new Set([...Object.keys(local), ...Object.keys(server)]);
  const differing = [...keys].filter((key) => !META_FIELDS.has(key) && !sameValue(local[key], server[key])).sort();
  // ما كتبه المستخدم بوحدته (enteredValue/enteredUnit) تكرار للوزن بالجرام: يُعرض الوزن فقط إن اختلف.
  return differing.includes("weightG") ? differing.filter((key) => !ENTERED_FIELDS.has(key)) : differing;
}

function FieldValue({ name, value, unit }: { name: string; value: unknown; unit: Unit }) {
  const { t, locale } = useT();
  if (value === null || value === undefined || value === "") return <span className="text-subtle">{t("conflict.empty")}</span>;
  if (name === "weightG" && typeof value === "number") {
    return (
      <bdi data-num="" dir="ltr">
        {formatWeight(value, unit)} {t(unit === "kg" ? "unit.kg" : "unit.lb")}
      </bdi>
    );
  }
  if (typeof value === "number") return <Num value={value} />;
  if (typeof value === "string") return <bdi>{value}</bdi>;
  if (typeof value === "boolean") return <Ltr>{String(value)}</Ltr>;
  if (typeof value === "object" && "ar" in value && "en" in value) return <bdi>{String((value as Record<string, unknown>)[locale])}</bdi>;
  const text = JSON.stringify(value);
  return <Ltr className="break-all text-sm">{text.length > 120 ? `${text.slice(0, 120)}…` : text}</Ltr>;
}

function Version({
  title,
  icon,
  version,
  fields,
  unit,
  testId,
}: {
  title: string;
  icon: React.ReactNode;
  version: AnyVersion;
  fields: string[];
  unit: Unit;
  testId: string;
}) {
  const { t, date } = useT();
  const when = date(new Date(version.updatedAt), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  return (
    <div data-testid={testId} className="min-w-0 flex-1 rounded-md bg-sunken p-3">
      <p className="flex items-center gap-2 text-sm font-bold">
        <span className="size-4 shrink-0 text-muted [&>svg]:size-full" aria-hidden="true">
          {icon}
        </span>
        {title}
      </p>
      <p className="mt-0.5 text-xs text-muted">{t("conflict.editedAt", { when })}</p>
      {version.deletedAt ? (
        <p className="mt-2 text-sm font-medium text-danger">{t("conflict.deleted")}</p>
      ) : fields.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{t("conflict.same")}</p>
      ) : (
        <dl className="mt-2 flex flex-col gap-1.5">
          {fields.map((name) => (
            <div key={name} className="flex flex-wrap items-baseline justify-between gap-x-3">
              <dt className="text-sm text-muted">{FIELD_LABEL[name] ? t(FIELD_LABEL[name]) : t("conflict.field.other", { name })}</dt>
              <dd className="font-display text-lg font-bold">
                <FieldValue name={name} value={version[name]} unit={unit} />
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

function ConflictCard({ conflict, unit }: { conflict: ConflictRecord; unit: Unit }) {
  const { t, date } = useT();
  const toast = useToast();
  const [busy, setBusy] = useState<"local" | "server" | null>(null);
  const bothAlive = !conflict.local.deletedAt && !conflict.server.deletedAt;
  const fields = bothAlive ? conflictDiffFields(conflict.local, conflict.server) : [];
  const table = t(`conflict.table.${conflict.table}` as `conflict.table.${SyncTableName}`);

  const resolve = async (choice: "local" | "server") => {
    setBusy(choice);
    try {
      await getRepo().resolveConflict(conflict.id, choice);
      toast.show({ message: t(choice === "local" ? "conflict.resolved.local" : "conflict.resolved.server"), tone: "success" });
    } catch {
      toast.show({ message: t("conflict.failed"), tone: "danger" });
      setBusy(null);
    }
  };

  return (
    <li data-testid="conflict-card" data-conflict-id={conflict.id}>
      <Surface tone="flat" padding="sm" className="flex flex-col gap-3">
        <div>
          <h4 className="font-bold">{t("conflict.item.title", { table })}</h4>
          <p className="text-xs text-muted">
            {t("conflict.detected", { when: date(new Date(conflict.detectedAt), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) })}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Version title={t("conflict.local")} icon={<Smartphone />} version={conflict.local} fields={fields} unit={unit} testId="conflict-local" />
          <Version title={t("conflict.server")} icon={<CloudCheck />} version={conflict.server} fields={fields} unit={unit} testId="conflict-server" />
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button variant="secondary" fullWidth loading={busy === "local"} disabled={busy === "server"} onClick={() => resolve("local")}>
            {t("conflict.keepLocal")}
          </Button>
          <Button variant="secondary" fullWidth loading={busy === "server"} disabled={busy === "local"} onClick={() => resolve("server")}>
            {t("conflict.keepServer")}
          </Button>
        </div>
      </Surface>
    </li>
  );
}

function headline(status: SyncStatus): { title: MessageKey; body: MessageKey; tone: "info" | "success" | "danger" } {
  if (status.level === "problem") {
    if (status.problem === "conflict") return { title: "syncSheet.problem.conflict.title", body: "syncSheet.problem.conflict.body", tone: "danger" };
    if (status.problem === "auth") return { title: "syncSheet.problem.auth.title", body: "syncSheet.problem.auth.body", tone: "danger" };
    return { title: "syncSheet.problem.rejected.title", body: "syncSheet.problem.rejected.body", tone: "danger" };
  }
  if (status.isGuest) return { title: "syncSheet.guest.title", body: "syncSheet.guest.body", tone: "info" };
  if (status.level === "device") return { title: "syncSheet.device.title", body: "syncSheet.device.body", tone: "info" };
  return { title: "syncSheet.account.title", body: status.lastSyncedAt ? "syncSheet.account.body" : "syncSheet.account.bodyNever", tone: "success" };
}

const TONE_CLASS = { info: "bg-info-soft text-info", success: "bg-success-soft text-success", danger: "bg-danger-soft text-danger" } as const;
const TONE_ICON = { info: Smartphone, success: CloudCheck, danger: TriangleAlert } as const;

export interface SyncSheetProps {
  open: boolean;
  onClose: () => void;
  status: SyncStatus | undefined;
}

/** ورقة تشرح حالة الحفظ: ماذا تعني، كم سجل ينتظر، ماذا تفعل، والتعارضات بنسختيها. */
export function SyncSheet({ open, onClose, status }: SyncSheetProps) {
  const { t, date } = useT();
  const userId = useUserId();
  const unit = useUnit();
  const conflicts = useConflicts(userId);
  const fmt = (iso: string) => date(new Date(iso), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

  let body: React.ReactNode = <p className="text-muted">{t("syncSheet.loading")}</p>;
  if (status) {
    const head = headline(status);
    const Icon = TONE_ICON[head.tone];
    body = (
      <div className="flex flex-col gap-5">
        <div className="flex items-start gap-3">
          <span className={`flex size-12 shrink-0 items-center justify-center rounded-lg ${TONE_CLASS[head.tone]}`} aria-hidden="true">
            <Icon className="size-6" />
          </span>
          <div className="min-w-0">
            <h3 className="font-display text-lg font-bold">{t(head.title)}</h3>
            <p className="mt-1 text-muted">{t(head.body, head.body === "syncSheet.account.body" && status.lastSyncedAt ? { when: fmt(status.lastSyncedAt) } : undefined)}</p>
            {status.isGuest && status.level !== "problem" && <p className="mt-2 text-muted">{t("syncSheet.guest.todo")}</p>}
          </div>
        </div>

        <dl className="grid grid-cols-3 gap-2 text-center" data-testid="sync-stats">
          {(
            [
              ["syncSheet.stat.pending", status.pending, "pending"],
              ["syncSheet.stat.conflicts", status.conflicts, "conflicts"],
              ["syncSheet.stat.errors", status.errors, "errors"],
            ] as const
          ).map(([key, value, id]) => (
            <div key={key} className="flex flex-col-reverse justify-end rounded-md bg-sunken px-2 py-3">
              <dt className="text-xs text-muted">{t(key)}</dt>
              <dd className="font-display text-2xl font-bold" data-testid={`sync-stat-${id}`}>
                <Num value={value} />
              </dd>
            </div>
          ))}
        </dl>

        {status.oldestPendingAt && (
          <p className="text-sm text-muted">
            {t("syncSheet.stat.oldest")}: <bdi>{fmt(status.oldestPendingAt)}</bdi>
          </p>
        )}
        {status.lastError && (
          <p className="text-sm text-muted">
            {t("syncSheet.lastError")}: <Ltr className="break-all">{status.lastError}</Ltr>
          </p>
        )}

        {conflicts && conflicts.length > 0 && (
          <section aria-labelledby="conflict-list-title">
            <h3 id="conflict-list-title" className="mb-2 font-display text-lg font-bold">
              {t("conflict.list.title")}
            </h3>
            <ul className="flex flex-col gap-3">
              {conflicts.map((conflict) => (
                <ConflictCard key={conflict.id} conflict={conflict} unit={unit} />
              ))}
            </ul>
          </section>
        )}
      </div>
    );
  }

  return (
    <Sheet open={open} onClose={onClose} title={t("syncSheet.title")}>
      {/* المؤشر يظهر في أكثر من مكان (الرأس، الجانب، الإعدادات): المحتوى يُرسم للورقة المفتوحة فقط. */}
      {open ? body : null}
    </Sheet>
  );
}
