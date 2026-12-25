"use client";

import { ChevronLeft, ChevronRight, Droplets, Flame, Beef, Pencil, Plus, Settings2, Star, Trash2 } from "lucide-react";
import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useState, type ReactNode } from "react";
import { ReasonLine } from "@/components/coach/reason";
import { PageHeader } from "@/components/shell/page-header";
import { Button, ButtonLink, IconButton, Input, NumberStepper, SegmentedControl, Sheet, Skeleton, SkeletonGroup, cn, useToast } from "@/components/ui";
import { saveExtra } from "@/lib/coach/extra";
import { getRepo } from "@/lib/db";
import type { ISODate, NutritionLog } from "@/lib/domain/types";
import { addDays } from "@/lib/engine/dates";
import type { MessageKey } from "@/lib/i18n";
import { Num, useT } from "@/lib/i18n/react";
import { ENTRY_LIMIT, QUICK_ADD, UNIT_OF, dayEntries, dayTotals, lastSevenDays, validAmount, weeklyAverages, type NutrientKind } from "@/lib/nutrition/log";
import {
  ACTIVITY_LEVELS,
  FAVOURITE_LABEL_MAX,
  FAVOURITE_LIMIT,
  LOSS_PACES,
  NUTRITION_EXTRA_KEY,
  WATER_STEP_ML,
  buildTargets,
  readPrefs,
  type Favourite,
  type NutritionPrefs,
} from "@/lib/nutrition/targets";
import { ENGINE_GOAL } from "@/lib/onboarding/recommend";
import { ageOf } from "@/lib/onboarding/safety";
import { useOnboardingProfile } from "@/lib/onboarding/store";
import { latestBodyWeightG } from "@/lib/progress";
import { useSettings, useUnit } from "@/lib/session/settings";
import { useUserId } from "@/lib/session/user";
import { formatWeight } from "@/lib/units";
import { dateForDisplay } from "@/lib/workout/dates";
import { useToday } from "@/lib/workout/program-state";

const KINDS: readonly NutrientKind[] = ["protein", "calories", "water"];
const KIND_LABEL: Record<NutrientKind, MessageKey> = { protein: "nutrition.kind.protein", calories: "nutrition.kind.calories", water: "nutrition.kind.water" };
const UNIT_LABEL: Record<NutrientKind, MessageKey> = { protein: "nutrition.unit.g", calories: "nutrition.unit.kcal", water: "nutrition.unit.ml" };
const KIND_ICON: Record<NutrientKind, ReactNode> = { protein: <Beef />, calories: <Flame />, water: <Droplets /> };

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.round(Math.random() * 1e9)}`);

type SheetState = { kind: "custom"; nutrient: NutrientKind } | { kind: "edit"; log: NutritionLog } | { kind: "settings" } | { kind: "fav" } | null;

function AmountForm({ nutrient, initial, initialNote, submitLabel, onSubmit }: { nutrient: NutrientKind; initial: number; initialNote: string; submitLabel: string; onSubmit: (amount: number, note: string) => void }) {
  const { t } = useT();
  const limit = ENTRY_LIMIT[nutrient];
  const [amount, setAmount] = useState(initial);
  const [note, setNote] = useState(initialNote);
  const ok = validAmount(nutrient, amount);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) onSubmit(amount, note.trim());
      }}
    >
      <NumberStepper label={t("nutrition.amount")} value={amount} onChange={setAmount} step={limit.step} min={limit.min} max={limit.max} unit={t(UNIT_LABEL[nutrient])} />
      {!ok && <p className="text-sm text-danger">{t("nutrition.invalid", { min: limit.min, max: limit.max })}</p>}
      <Input label={t("nutrition.note")} value={note} maxLength={60} placeholder={t("nutrition.note.placeholder")} onChange={(e) => setNote(e.target.value)} />
      <Button type="submit" size="lg" fullWidth disabled={!ok} data-testid="amount-submit">
        {submitLabel}
      </Button>
    </form>
  );
}

function FavouriteForm({ onSubmit }: { onSubmit: (f: Omit<Favourite, "id">) => void }) {
  const { t } = useT();
  const [label, setLabel] = useState("");
  const [proteinG, setProtein] = useState(0);
  const [kcal, setKcal] = useState(0);
  const [error, setError] = useState(false);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (label.trim() === "" || (proteinG <= 0 && kcal <= 0)) return setError(true);
        onSubmit({ label: label.trim().slice(0, FAVOURITE_LABEL_MAX), proteinG, kcal });
      }}
    >
      <Input label={t("nutrition.fav.name")} value={label} maxLength={FAVOURITE_LABEL_MAX} placeholder={t("nutrition.fav.name.placeholder")} onChange={(e) => setLabel(e.target.value)} error={error ? t("nutrition.fav.invalid") : undefined} data-testid="fav-name" />
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberStepper label={t("nutrition.fav.protein")} value={proteinG} onChange={setProtein} step={5} min={0} max={ENTRY_LIMIT.protein.max} />
        <NumberStepper label={t("nutrition.fav.kcal")} value={kcal} onChange={setKcal} step={50} min={0} max={ENTRY_LIMIT.calories.max} />
      </div>
      <Button type="submit" size="lg" fullWidth data-testid="fav-save">
        {t("nutrition.fav.save")}
      </Button>
    </form>
  );
}

export function NutritionScreen() {
  const { t, tn, date, locale } = useT();
  const toast = useToast();
  const userId = useUserId();
  const unit = useUnit();
  const today = useToday();
  const settings = useSettings();
  const profile = useOnboardingProfile();
  const logs = useLiveQuery(() => getRepo().listRecords("nutritionLogs", userId), [userId], undefined);
  const bodyMetrics = useLiveQuery(() => getRepo().listRecords("bodyMetrics", userId), [userId], undefined);
  const [offset, setOffset] = useState(0);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [showWhy, setShowWhy] = useState(false);

  const prefs = useMemo(() => readPrefs(settings?.extra), [settings]);
  const weightG = bodyMetrics ? (latestBodyWeightG(bodyMetrics) ?? profile?.weightG ?? null) : null;
  const targets = useMemo(() => {
    if (!today || profile === undefined || !bodyMetrics) return null;
    const pregnant = profile?.womensHealth === "pregnant" || profile?.womensHealth === "postpartum";
    return buildTargets({
      sex: profile?.sex ?? null,
      age: profile ? ageOf(profile, Number(today.slice(0, 4))) : null,
      heightCm: profile?.heightCm ?? null,
      weightG,
      goal: ENGINE_GOAL[profile?.goal ?? "general"],
      daysPerWeek: profile?.daysPerWeek ?? null,
      pregnantOrBreastfeeding: pregnant,
      prefs,
    });
  }, [today, profile, bodyMetrics, weightG, prefs]);

  if (!today || settings === undefined || !logs || !targets) {
    return (
      <SkeletonGroup>
        <Skeleton className="h-10 w-40" />
        <Skeleton className="mt-4 h-56 w-full rounded-xl" />
      </SkeletonGroup>
    );
  }

  const day: ISODate = addDays(today, offset);
  const totals = dayTotals(logs, day);
  const entries = dayEntries(logs, day);
  const averages = weeklyAverages(logs, today);
  const week = lastSevenDays(logs, today);
  const target: Record<NutrientKind, number | null> = targets.ready ? { protein: targets.protein.targetG, calories: targets.calories.target, water: targets.waterMl } : { protein: null, calories: null, water: null };
  const dayLabel = date(dateForDisplay(day), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

  const fail = () => toast.show({ message: t("nutrition.saveError"), tone: "danger" });

  const add = async (nutrient: NutrientKind, amount: number, note = "") => {
    if (!validAmount(nutrient, amount)) return;
    try {
      await getRepo().createRecord("nutritionLogs", userId, { date: day, loggedAt: new Date().toISOString(), kind: nutrient, amount, unit: UNIT_OF[nutrient], ...(note ? { note } : {}) });
      toast.show({ message: t("nutrition.added", { amount, unit: t(UNIT_LABEL[nutrient]) }), tone: "success" });
    } catch {
      fail();
    }
  };

  const update = async (log: NutritionLog, amount: number, note: string) => {
    try {
      await getRepo().updateRecord("nutritionLogs", log.id, { amount, note: note || undefined });
      toast.show({ message: t("nutrition.saved"), tone: "success" });
    } catch {
      fail();
    }
  };

  const remove = async (log: NutritionLog) => {
    try {
      await getRepo().softDelete("nutritionLogs", log.id);
      toast.show({ message: t("nutrition.deleted"), action: { label: t("action.undo"), onClick: () => void getRepo().undoDelete("nutritionLogs", log.id).catch(fail) } });
    } catch {
      fail();
    }
  };

  const savePrefs = (next: NutritionPrefs) => saveExtra(userId, NUTRITION_EXTRA_KEY, next).catch(fail);

  const logFavourite = async (f: Favourite) => {
    try {
      const loggedAt = new Date().toISOString();
      if (f.proteinG > 0) await getRepo().createRecord("nutritionLogs", userId, { date: day, loggedAt, kind: "protein", amount: f.proteinG, unit: "g", note: f.label });
      if (f.kcal > 0) await getRepo().createRecord("nutritionLogs", userId, { date: day, loggedAt, kind: "calories", amount: f.kcal, unit: "kcal", note: f.label });
      toast.show({ message: t("nutrition.fav.logged", { name: f.label }), tone: "success" });
    } catch {
      fail();
    }
  };

  const sheetNutrient = sheet?.kind === "custom" ? sheet.nutrient : sheet?.kind === "edit" ? (sheet.log.kind as NutrientKind) : null;

  return (
    <div className="mx-auto max-w-2xl" data-testid="nutrition-screen" data-ready={targets.ready}>
      <PageHeader title={t("nutrition.title")} trailing={targets.ready ? <IconButton label={t("nutrition.settings")} icon={<Settings2 />} onClick={() => setSheet({ kind: "settings" })} data-testid="nutrition-settings" /> : undefined}>
        <p className="mt-1 text-muted">{t("nutrition.subtitle")}</p>
      </PageHeader>

      {!targets.ready && (
        <section className="mb-4 rounded-xl border border-dashed border-border-strong p-4" data-testid="nutrition-missing">
          <h2 className="font-display text-lg font-bold">{t("nutrition.missing.title")}</h2>
          <p className="mt-1 text-sm text-muted">{t("nutrition.missing.body")}</p>
          <p className="mt-2 text-sm">{targets.missing.map((m) => t(`coach.missing.${m}`)).join(t("list.separator"))}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {targets.missing.some((m) => m !== "weight") && (
              <ButtonLink href="/onboarding" variant="secondary" size="md">
                {t("nutrition.missing.profile")}
              </ButtonLink>
            )}
            {targets.missing.includes("weight") && (
              <ButtonLink href="/progress/body" variant="secondary" size="md">
                {t("nutrition.missing.weight")}
              </ButtonLink>
            )}
          </div>
        </section>
      )}

      <div className="mb-3 flex items-center justify-between gap-2">
        <IconButton label={t("nutrition.day.prev")} icon={<ChevronRight className="ltr:-scale-x-100" />} onClick={() => setOffset((o) => Math.max(-30, o - 1))} disabled={offset <= -30} data-testid="day-prev" />
        <div className="min-w-0 text-center">
          <h2 className="font-display text-lg font-bold" data-testid="day-title" data-date={day}>
            {offset === 0 ? t("nutrition.log") : t("nutrition.log.date", { date: dayLabel })}
          </h2>
          {offset === 0 && <p className="text-sm text-muted">{dayLabel}</p>}
        </div>
        <IconButton label={t("nutrition.day.next")} icon={<ChevronLeft className="ltr:-scale-x-100" />} onClick={() => setOffset((o) => Math.min(0, o + 1))} disabled={offset >= 0} data-testid="day-next" />
      </div>

      <div className="flex flex-col gap-3">
        {KINDS.map((k) => {
          const goal = target[k];
          const value = totals[k];
          const ratio = goal ? Math.min(1, value / goal) : 0;
          const unitLabel = t(UNIT_LABEL[k]);
          return (
            <section key={k} className="rounded-xl border border-border bg-surface p-4" data-testid={`nutrient-${k}`} data-total={value} data-target={goal ?? ""}>
              <div className="flex items-center gap-2">
                <span className="size-5 shrink-0 text-muted [&>svg]:size-full" aria-hidden="true">
                  {KIND_ICON[k]}
                </span>
                <h3 className="font-sans text-base font-bold">{t(KIND_LABEL[k])}</h3>
              </div>
              <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
                <span className="font-display text-3xl font-extrabold">
                  <Num value={value} />
                </span>
                <span className="text-muted">
                  {goal !== null ? (
                    <>
                      {t("nutrition.of", { target: goal })} {unitLabel}
                    </>
                  ) : (
                    <>
                      {unitLabel} · {t("nutrition.noTarget")}
                    </>
                  )}
                </span>
              </p>
              {goal !== null && (
                <div
                  role="progressbar"
                  aria-label={t("nutrition.progress.label", { kind: t(KIND_LABEL[k]), value, target: goal, unit: unitLabel })}
                  aria-valuemin={0}
                  aria-valuemax={goal}
                  aria-valuenow={Math.min(value, goal)}
                  className="mt-2 h-2 overflow-hidden rounded-full bg-sunken"
                >
                  <div className={cn("h-full origin-[inline-start] rounded-full", ratio >= 1 ? "bg-success" : "bg-accent-graphic")} style={{ inlineSize: `${Math.round(ratio * 100)}%` }} />
                </div>
              )}
              {k === "protein" && targets.ready && (
                <p className="mt-1 text-sm text-muted">
                  {t("nutrition.protein.range", { min: targets.protein.minG, max: targets.protein.maxG })}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={t("nutrition.quick")}>
                {QUICK_ADD[k].map((amount) => (
                  <Button key={amount} variant="secondary" size="md" iconStart={<Plus />} aria-label={t("nutrition.add", { amount, unit: unitLabel, kind: t(KIND_LABEL[k]) })} onClick={() => void add(k, amount)} data-testid={`add-${k}-${amount}`}>
                    <Num value={amount} />
                  </Button>
                ))}
                <Button variant="ghost" size="md" onClick={() => setSheet({ kind: "custom", nutrient: k })} data-testid={`custom-${k}`}>
                  {t("nutrition.custom")}
                </Button>
              </div>
            </section>
          );
        })}
      </div>

      {targets.ready && (
        <section className="mt-4 rounded-xl bg-sunken p-4" data-testid="nutrition-why">
          <button type="button" aria-expanded={showWhy} onClick={() => setShowWhy((v) => !v)} className="flex min-h-touch w-full items-center justify-between gap-2 text-start font-bold" data-testid="why-toggle">
            {t("nutrition.why")}
            <ChevronLeft className={cn("size-5 shrink-0 transition-ui", showWhy ? "rotate-90" : "-rotate-90")} aria-hidden="true" />
          </button>
          {showWhy && (
            <div className="mt-1 flex flex-col gap-2 text-sm text-muted">
              <p>{t("nutrition.why.weight", { weight: formatWeight(Math.round(targets.weightKg * 1000), unit, { withUnit: true, locale }) })}</p>
              <p>{t("nutrition.why.bmr", { bmr: targets.calories.bmr, tdee: targets.calories.tdee })}</p>
              <p>{t("nutrition.why.equation")}</p>
              <ReasonLine reason={targets.calories.reason} />
              <p data-testid="why-floor">{t("nutrition.why.floor", { floor: targets.calories.floor })}</p>
              {targets.losing && targets.calories.expectedWeeklyLossKg > 0 && <p>{t("nutrition.why.loss", { kg: Math.round(targets.calories.expectedWeeklyLossKg * 100) / 100 })}</p>}
              <ReasonLine reason={targets.protein.reason} />
              <p>{t(targets.waterCustom ? "nutrition.why.waterCustom" : "nutrition.why.water")}</p>
            </div>
          )}
        </section>
      )}

      <section className="mt-6" aria-labelledby="entries-title">
        <h2 id="entries-title" className="font-display text-lg font-bold">
          {t("nutrition.entries")}
        </h2>
        {entries.length === 0 ? (
          <p className="mt-2 rounded-xl border border-dashed border-border p-4 text-sm text-muted" data-testid="entries-empty">
            {t("nutrition.entries.empty")}
          </p>
        ) : (
          <ul className="mt-2 flex flex-col divide-y divide-border rounded-xl border border-border bg-surface" data-testid="entries">
            {entries.map((log) => {
              const k = log.kind as NutrientKind;
              const vars = { kind: t(KIND_LABEL[k]), amount: log.amount, unit: t(UNIT_LABEL[k]) };
              return (
                <li key={log.id} className="flex items-center gap-2 py-1 ps-4 pe-1" data-kind={k} data-amount={log.amount}>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {t(KIND_LABEL[k])} · <Num value={log.amount} /> {t(UNIT_LABEL[k])}
                    </p>
                    <p className="truncate text-sm text-muted">
                      {date(new Date(log.loggedAt), { hour: "numeric", minute: "2-digit" })}
                      {log.note ? ` · ${log.note}` : ""}
                    </p>
                  </div>
                  <IconButton label={t("nutrition.entry.edit", vars)} icon={<Pencil />} onClick={() => setSheet({ kind: "edit", log })} />
                  <IconButton label={t("nutrition.entry.delete", vars)} icon={<Trash2 />} onClick={() => void remove(log)} />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="mt-6" aria-labelledby="fav-title">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="fav-title" className="font-display text-lg font-bold">
            {t("nutrition.fav")}
          </h2>
          {prefs.favourites.length < FAVOURITE_LIMIT && (
            <Button variant="secondary" size="md" iconStart={<Star />} onClick={() => setSheet({ kind: "fav" })} data-testid="fav-add">
              {t("nutrition.fav.add")}
            </Button>
          )}
        </div>
        <p className="mt-1 text-sm text-muted">{t("nutrition.fav.hint")}</p>
        {prefs.favourites.length > 0 && (
          <ul className="mt-2 flex flex-col gap-2" data-testid="favourites">
            {prefs.favourites.map((f) => (
              <li key={f.id} className="flex items-center gap-2 rounded-xl border border-border bg-surface py-1 ps-4 pe-1">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{f.label}</p>
                  <p className="text-sm text-muted">{t("nutrition.fav.meta", { protein: f.proteinG, kcal: f.kcal })}</p>
                </div>
                <IconButton label={t("nutrition.fav.log", { name: f.label })} icon={<Plus />} variant="secondary" onClick={() => void logFavourite(f)} />
                <IconButton label={t("nutrition.fav.remove", { name: f.label })} icon={<Trash2 />} onClick={() => void savePrefs({ ...prefs, favourites: prefs.favourites.filter((x) => x.id !== f.id) })} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-6" aria-labelledby="week-avg-title" data-testid="nutrition-week">
        <h2 id="week-avg-title" className="font-display text-lg font-bold">
          {t("nutrition.week")}
        </h2>
        <ul className="mt-2 flex flex-col gap-2">
          {KINDS.map((k) => {
            const a = averages[k];
            const max = Math.max(target[k] ?? 0, ...week.map((d) => d.totals[k]));
            return (
              <li key={k} className="rounded-xl border border-border bg-surface p-4" data-testid={`avg-${k}`} data-avg={a.avg ?? ""} data-days={a.daysLogged}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <h3 className="font-sans text-sm font-medium text-muted">{t(KIND_LABEL[k])}</h3>
                  <p className="text-sm text-muted">{a.avg === null ? t("nutrition.week.none") : tn("nutrition.week.days", a.daysLogged)}</p>
                </div>
                {a.avg !== null && (
                  <p className="font-display text-2xl font-bold">
                    <Num value={a.avg} /> <span className="font-sans text-sm font-normal text-muted">{t(UNIT_LABEL[k])}</span>
                  </p>
                )}
                {a.avg !== null && max > 0 && (
                  <ol className="mt-2 flex h-12 items-end gap-1" aria-label={t("nutrition.week.chart", { kind: t(KIND_LABEL[k]) })}>
                    {week.map((d) => (
                      <li key={d.date} className="flex h-full flex-1 items-end" title={t("nutrition.week.bar", { date: date(dateForDisplay(d.date), { weekday: "short", timeZone: "UTC" }), value: d.totals[k], unit: t(UNIT_LABEL[k]) })}>
                        <span className="sr-only">{t("nutrition.week.bar", { date: date(dateForDisplay(d.date), { weekday: "long", timeZone: "UTC" }), value: d.totals[k], unit: t(UNIT_LABEL[k]) })}</span>
                        <span aria-hidden="true" className={cn("w-full rounded-sm", d.totals[k] > 0 ? "bg-accent-graphic" : "bg-sunken")} style={{ blockSize: d.totals[k] > 0 ? `${Math.max(8, Math.round((d.totals[k] / max) * 100))}%` : "0.25rem" }} />
                      </li>
                    ))}
                  </ol>
                )}
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-sm text-subtle">{t("nutrition.week.note")}</p>
      </section>

      <p className="mt-6 rounded-xl border border-border p-4 text-sm text-muted" data-testid="nutrition-disclaimer">
        {t("nutrition.disclaimer")}
      </p>

      <Sheet
        open={sheet?.kind === "custom" || sheet?.kind === "edit"}
        onClose={() => setSheet(null)}
        title={sheet?.kind === "edit" ? t("nutrition.edit.title") : sheetNutrient ? t("nutrition.custom.title", { kind: t(KIND_LABEL[sheetNutrient]) }) : ""}
      >
        {sheet?.kind === "custom" && (
          <AmountForm
            key={`c-${sheet.nutrient}`}
            nutrient={sheet.nutrient}
            initial={QUICK_ADD[sheet.nutrient][0]}
            initialNote=""
            submitLabel={t("action.save")}
            onSubmit={(amount, note) => {
              const nutrient = sheet.nutrient;
              setSheet(null);
              void add(nutrient, amount, note);
            }}
          />
        )}
        {sheet?.kind === "edit" && (
          <AmountForm
            key={`e-${sheet.log.id}`}
            nutrient={sheet.log.kind as NutrientKind}
            initial={sheet.log.amount}
            initialNote={sheet.log.note ?? ""}
            submitLabel={t("action.save")}
            onSubmit={(amount, note) => {
              const log = sheet.log;
              setSheet(null);
              void update(log, amount, note);
            }}
          />
        )}
      </Sheet>

      <Sheet open={sheet?.kind === "fav"} onClose={() => setSheet(null)} title={t("nutrition.fav.add")} description={t("nutrition.fav.hint")}>
        {sheet?.kind === "fav" && (
          <FavouriteForm
            onSubmit={(f) => {
              setSheet(null);
              void savePrefs({ ...prefs, favourites: [...prefs.favourites, { ...f, id: newId() }] });
            }}
          />
        )}
      </Sheet>

      <Sheet open={sheet?.kind === "settings"} onClose={() => setSheet(null)} title={t("nutrition.settings")}>
        {targets.ready && (
          <div className="flex flex-col gap-5">
            <fieldset>
              <legend className="font-medium">{t("nutrition.activity")}</legend>
              {targets.activityDerived && <p className="text-sm text-muted">{t("nutrition.activity.derived")}</p>}
              <div className="mt-2 flex flex-col gap-2">
                {ACTIVITY_LEVELS.map((level) => (
                  <label key={level} className={cn("flex min-h-touch cursor-pointer items-center gap-3 rounded-lg border px-3 py-2", targets.activity === level ? "border-fg bg-sunken" : "border-border")}>
                    <input type="radio" name="activity" className="size-5 accent-[var(--accent)]" checked={targets.activity === level} onChange={() => void savePrefs({ ...prefs, activity: level })} data-testid={`activity-${level}`} />
                    <span className="min-w-0">
                      <span className="block font-medium">{t(`nutrition.activity.${level}`)}</span>
                      <span className="block text-sm text-muted">{t(`nutrition.activity.hint.${level}`)}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            {targets.losing && (
              <div>
                <SegmentedControl
                  label={t("nutrition.pace")}
                  options={LOSS_PACES.map((p) => ({ value: p, label: t("nutrition.pace.option", { pct: Math.round(p * 10000) / 100 }) }))}
                  value={prefs.pace ?? 0.005}
                  onChange={(pace) => void savePrefs({ ...prefs, pace })}
                />
                <p className="mt-1 text-sm text-muted">{t("nutrition.pace.hint")}</p>
              </div>
            )}
            <div>
              <NumberStepper label={t("nutrition.waterGoal")} value={targets.waterMl} onChange={(v) => void savePrefs({ ...prefs, waterGoalMl: v })} step={WATER_STEP_ML} min={500} max={6000} />
              {targets.waterCustom && (
                <Button className="mt-2" variant="ghost" size="md" onClick={() => void savePrefs({ ...prefs, waterGoalMl: null })}>
                  {t("nutrition.waterGoal.auto")}
                </Button>
              )}
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}
