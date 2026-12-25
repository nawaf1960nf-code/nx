"use client";

import { ClipboardCheck, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/shell/page-header";
import { Button, Card, IconButton, Input, Sheet, Tag, useToast } from "@/components/ui";
import { getRepo } from "@/lib/db";
import type { FitnessTestKind } from "@/lib/engine";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/react";
import { clockToSeconds, scheduledKinds, testCards, type TestCard, type TestEntry } from "@/lib/progress";
import { parseDecimal, parseInteger, parseWeightInput } from "@/lib/units";
import { isValidISODate } from "@/lib/workout/dates";
import { formatClock } from "@/lib/workout/timer";
import { CoachLine, Delta, ProgressLoading, ProgressNav } from "./parts";
import { useFmt, useProgressData, type Fmt, type ProgressData } from "./use-progress-data";

const NAME: Record<FitnessTestKind, MessageKey> = {
  row_1000m: "progress.test.row_1000m",
  farmer_carry: "progress.test.farmer_carry",
  run_3km: "progress.test.run_3km",
  pushups: "progress.test.pushups",
  plank: "progress.test.plank",
  bw_squat: "progress.test.bw_squat",
  walk_6min: "progress.test.walk_6min",
};
const HOW: Record<FitnessTestKind, MessageKey> = {
  row_1000m: "progress.test.how.row_1000m",
  farmer_carry: "progress.test.how.farmer_carry",
  run_3km: "progress.test.how.run_3km",
  pushups: "progress.test.how.pushups",
  plank: "progress.test.how.plank",
  bw_squat: "progress.test.how.bw_squat",
  walk_6min: "progress.test.how.walk_6min",
};
const MEASURE: Record<"sec" | "m" | "reps", MessageKey> = { sec: "progress.test.measure.sec", m: "progress.test.measure.m", reps: "progress.test.measure.reps" };

function useValueText(): (unit: "sec" | "m" | "reps", value: number) => string {
  const { t, num } = useT();
  return (unit, value) => (unit === "sec" ? formatClock(value) : unit === "m" ? `${num(value)} ${t("progress.unit.m")}` : num(value));
}

function TestForm({ data, fmt, card, onClose }: { data: ProgressData; fmt: Fmt; card: TestCard; onClose: () => void }) {
  const { t } = useT();
  const toast = useToast();
  const unit = card.meta.unit;
  const [date, setDate] = useState<string>(data.today);
  const [minutes, setMinutes] = useState("");
  const [seconds, setSeconds] = useState("");
  const [amount, setAmount] = useState("");
  const lastWeight = card.latest?.result.weightG;
  const [weight, setWeight] = useState(lastWeight ? fmt.weight(lastWeight) : "");
  const [errors, setErrors] = useState<{ date?: string; value?: string; weight?: string }>({});
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const next: typeof errors = {};
    if (!isValidISODate(date) || date > data.today) next.date = t("progress.body.error.date");
    let value: number | null;
    if (unit === "sec") {
      const m = minutes.trim() === "" ? 0 : parseInteger(minutes);
      const s = seconds.trim() === "" ? 0 : parseInteger(seconds);
      value = m === null || s === null ? null : clockToSeconds(m, s);
      if (value === null || value > 6 * 3600) next.value = t("progress.test.error.time");
    } else {
      value = unit === "reps" ? parseInteger(amount) : parseDecimal(amount);
      if (value === null || value <= 0 || value > (unit === "reps" ? 1000 : 100_000)) next.value = t(unit === "reps" ? "progress.test.error.reps" : "progress.test.error.distance");
    }
    let weightG: number | null = null;
    if (card.kind === "farmer_carry") {
      const parsed = parseWeightInput(weight, data.unit);
      if (!parsed || parsed.grams <= 0 || parsed.grams > 200_000) next.weight = t("progress.test.error.weight");
      else weightG = parsed.grams;
    }
    setErrors(next);
    if (next.date || next.value || next.weight || value === null) return;
    setBusy(true);
    try {
      const [y, m, d] = date.split("-").map(Number);
      const performedAt = date === data.today ? new Date().toISOString() : new Date(y, m - 1, d, 12).toISOString();
      await getRepo().createRecord("fitnessTests", data.userId, { testId: card.kind, performedAt, value, unit, ...(weightG !== null ? { details: { weightG } } : {}) });
      toast.show({ tone: "success", message: t("progress.test.saved") });
      onClose();
    } catch {
      toast.show({ tone: "danger", message: t("progress.body.saveError") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={t(NAME[card.kind])}
      description={t(HOW[card.kind])}
      footer={
        <Button size="lg" fullWidth loading={busy} onClick={() => void save()} data-testid="test-save">
          {busy ? t("action.saving") : t("progress.test.save")}
        </Button>
      }
    >
      <div className="flex flex-col gap-4" data-testid="test-form" data-kind={card.kind}>
        <Input label={t("progress.body.date")} type="date" max={data.today} value={date} onChange={(e) => setDate(e.target.value)} error={errors.date} data-testid="test-date" />
        {card.kind === "farmer_carry" && (
          <Input
            label={t("progress.test.weightEach", { unit: fmt.unitLabel })}
            inputMode="decimal"
            dir="ltr"
            autoComplete="off"
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
            error={errors.weight}
            hint={t("progress.test.weightHint")}
            data-testid="test-weight"
          />
        )}
        {unit === "sec" ? (
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">{t(MEASURE.sec)}</legend>
            <div dir="ltr" className="grid grid-cols-2 gap-3">
              <Input label={t("progress.test.minutes")} inputMode="numeric" dir="ltr" autoComplete="off" value={minutes} onChange={(e) => setMinutes(e.target.value)} data-testid="test-minutes" />
              <Input label={t("progress.test.seconds")} inputMode="numeric" dir="ltr" autoComplete="off" value={seconds} onChange={(e) => setSeconds(e.target.value)} data-testid="test-seconds" />
            </div>
            {errors.value && (
              <p role="alert" className="mt-1.5 text-sm text-danger" data-testid="test-error">
                {errors.value}
              </p>
            )}
          </fieldset>
        ) : (
          <Input label={t(MEASURE[unit])} inputMode={unit === "reps" ? "numeric" : "decimal"} dir="ltr" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} error={errors.value} data-testid="test-amount" />
        )}
      </div>
    </Sheet>
  );
}

function History({ card, fmt, onDelete }: { card: TestCard; fmt: Fmt; onDelete: (entry: TestEntry) => void }) {
  const { t } = useT();
  const text = useValueText();
  const rows = [...card.history].reverse().slice(0, 4);
  return (
    <ul className="mt-3 flex flex-col divide-y divide-border" data-testid="test-history">
      {rows.map((e) => (
        <li key={e.record.id} className="flex items-center gap-2 py-1.5" data-testid="test-result" data-value={e.result.value}>
          <span className="min-w-0 flex-1">
            <span className="font-display text-lg font-bold">
              <Delta text={text(card.meta.unit, e.result.value)} />
            </span>
            {e.result.weightG ? (
              <span className="ms-2 text-sm text-muted">
                {t("progress.test.atWeight", { weight: fmt.weight(e.result.weightG), unit: fmt.unitLabel })}
              </span>
            ) : null}
            <span className="block text-sm text-muted">{fmt.dayLong(e.result.date)}</span>
          </span>
          <IconButton label={t("progress.test.deleteRow", { date: fmt.day(e.result.date) })} icon={<Trash2 />} onClick={() => onDelete(e)} data-testid="test-delete" />
        </li>
      ))}
    </ul>
  );
}

export function TestsScreen() {
  const { t } = useT();
  const data = useProgressData();
  return (
    <div className="mx-auto max-w-5xl" data-testid="progress-tests">
      <PageHeader title={t("progress.test.title")} />
      <ProgressNav />
      {data === undefined ? <ProgressLoading /> : <TestsBody data={data} />}
    </div>
  );
}

function TestsBody({ data }: { data: ProgressData }) {
  const { t, tn } = useT();
  const toast = useToast();
  const fmt = useFmt(data.unit, data.library);
  const text = useValueText();
  const scheduled = useMemo(() => (data.plan && data.plan.now.status !== "not_started" ? scheduledKinds(data.plan.plan.tests) : []), [data.plan]);
  const cards = useMemo(() => testCards(data.fitnessTests, data.today, data.toLocalDate, scheduled), [data, scheduled]);
  const [open, setOpen] = useState<FitnessTestKind | null>(null);
  const openCard = cards.find((c) => c.kind === open);

  const remove = async (entry: TestEntry) => {
    try {
      await getRepo().softDelete("fitnessTests", entry.record.id);
      toast.show({ tone: "neutral", message: t("progress.test.deleted"), action: { label: t("action.undo"), onClick: () => void getRepo().undoDelete("fitnessTests", entry.record.id) } });
    } catch {
      toast.show({ tone: "danger", message: t("progress.body.saveError") });
    }
  };

  const section = (group: "fitness" | "level", title: MessageKey, note: MessageKey) => (
    <section aria-label={t(title)} className="min-w-0">
      <h2 className="font-display text-xl font-bold">{t(title)}</h2>
      <p className="mb-3 text-muted">{t(note)}</p>
      <div className="flex flex-col gap-3">
        {cards
          .filter((c) => c.meta.group === group)
          .sort((a, b) => Number(b.scheduled) - Number(a.scheduled))
          .map((card) => {
            const latest = card.latest;
            const prev = card.history.length > 1 ? card.history[card.history.length - 2] : null;
            return (
              <Card key={card.kind} title={t(NAME[card.kind])} headingLevel={3} trailing={card.scheduled ? <Tag tone="accent">{t("progress.test.scheduled")}</Tag> : undefined} data-testid={`test-card-${card.kind}`} data-scheduled={card.scheduled ? "1" : "0"} data-count={card.history.length}>
                <p className="text-muted">{t(HOW[card.kind])}</p>
                {latest ? (
                  <div className="mt-3" data-testid="test-latest" data-outcome={latest.comparison.outcome}>
                    <CoachLine tone={latest.comparison.outcome === "improved" ? "success" : "neutral"} testId="test-comparison">
                      {fmt.reason(latest.comparison.reason)}
                      {prev && latest.comparison.comparable && (
                        <span className="block text-sm text-muted">
                          {t("progress.test.prevNow", { prev: text(card.meta.unit, prev.result.value), now: text(card.meta.unit, latest.result.value) })}
                        </span>
                      )}
                    </CoachLine>
                    <History card={card} fmt={fmt} onDelete={(e) => void remove(e)} />
                    {card.due && (
                      <p className="mt-2 text-sm text-muted" data-testid="test-due">
                        {card.due.due ? t("progress.test.dueNow") : tn("progress.test.dueIn", card.due.daysLeft)}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-muted" data-testid="test-none">
                    {t("progress.test.none")}
                  </p>
                )}
                <Button className="mt-3" variant={card.scheduled && !latest ? "primary" : "secondary"} iconStart={<Plus />} onClick={() => setOpen(card.kind)} data-testid={`test-add-${card.kind}`}>
                  {t("progress.test.add")}
                </Button>
              </Card>
            );
          })}
      </div>
    </section>
  );

  return (
    <>
      {scheduled.length > 0 ? (
        <CoachLine tone="accent" className="mb-4" testId="tests-scheduled">
          {t("progress.test.scheduledNote", { week: data.plan?.now.week ?? 1 })}
        </CoachLine>
      ) : (
        <p className="mb-4 flex items-start gap-2 text-muted" data-testid="tests-intro">
          <ClipboardCheck className="mt-1 size-5 shrink-0" aria-hidden="true" />
          <span>{t(data.fitnessTests.length === 0 ? "progress.test.intro.empty" : "progress.test.intro")}</span>
        </p>
      )}
      <div className="grid gap-6 lg:grid-cols-2 lg:items-start" data-testid="tests">
        {section("fitness", "progress.test.group.fitness", "progress.test.group.fitnessNote")}
        {section("level", "progress.test.group.level", "progress.test.group.levelNote")}
      </div>
      {openCard && <TestForm key={openCard.kind} data={data} fmt={fmt} card={openCard} onClose={() => setOpen(null)} />}
    </>
  );
}
