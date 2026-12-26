"use client";

import { Gauge, ShieldAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/shell/page-header";
import { Button, Input, Skeleton, SkeletonGroup, Tag, useToast } from "@/components/ui";
import { getRepo } from "@/lib/db";
import type { Level } from "@/lib/domain/types";
import { FITNESS_TESTS, levelFromTest, type LevelTestResult } from "@/lib/engine";
import { userLevel } from "@/lib/coach/level";
import type { MessageKey } from "@/lib/i18n";
import { Num, useT } from "@/lib/i18n/react";
import { isMinor } from "@/lib/onboarding/safety";
import { useOnboardingProfile } from "@/lib/onboarding/store";
import { useSettings } from "@/lib/session/settings";
import { useUserId } from "@/lib/session/user";
import { dateForDisplay } from "@/lib/workout/dates";
import { useToday } from "@/lib/workout/program-state";
import { BackLink } from "./back-link";
import { saveLevel, useUserLevel } from "./hooks";
import { ReasonLine } from "./reason";
import { Stagger } from "@/components/ui/motion";

type TestKind = LevelTestResult["items"][number]["test"];
const TESTS: readonly { kind: TestKind; max: number }[] = [
  { kind: "pushups", max: 200 },
  { kind: "plank", max: 1200 },
  { kind: "bw_squat", max: 50 },
  { kind: "walk_6min", max: 1500 },
];
const LEVEL_KEY: Record<Level, MessageKey> = { beginner: "coach.level.beginner", intermediate: "coach.level.intermediate", advanced: "coach.level.advanced" };

function parse(raw: string, max: number): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const n = Number(trimmed);
  return Number.isInteger(n) && n >= 0 && n <= max ? n : null;
}

export function LevelScreen() {
  const { t, date } = useT();
  const toast = useToast();
  const userId = useUserId();
  const today = useToday();
  const settings = useSettings();
  const profile = useOnboardingProfile();
  const current = useUserLevel();
  const [values, setValues] = useState<Record<TestKind, string>>({ pushups: "", plank: "", bw_squat: "", walk_6min: "" });
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);

  const parsed = useMemo(() => Object.fromEntries(TESTS.map(({ kind, max }) => [kind, parse(values[kind], max)])) as Record<TestKind, number | null>, [values]);
  const invalid = TESTS.filter(({ kind }) => values[kind].trim() !== "" && parsed[kind] === null).map((x) => x.kind);
  const doneCount = TESTS.filter(({ kind }) => parsed[kind] !== null).length;
  // بلا جنس معروف نأخذ حدّ الضغط الأعلى (الأكثر تحفظًا).
  const sex = profile?.sex ?? settings?.sex ?? "male";
  const result = useMemo(() => levelFromTest({ sex, pushups: parsed.pushups, plankSec: parsed.plank, squats: parsed.bw_squat, walk6minM: parsed.walk_6min }), [sex, parsed]);

  if (!today || settings === undefined || profile === undefined || current === undefined) {
    return (
      <SkeletonGroup>
        <Skeleton className="h-10 w-48" />
        <Skeleton className="mt-4 h-40 w-full rounded-xl" />
      </SkeletonGroup>
    );
  }

  const year = Number(today.slice(0, 4));
  const minor = profile ? isMinor(profile, year) : false;
  const pregnancy = profile?.womensHealth === "pregnant" || profile?.womensHealth === "postpartum";
  const blocked = minor || pregnancy;
  const applied = result.startingLevel && today ? userLevel(profile, { tested: result.startingLevel, testedOn: today, points: result.totalPoints, max: result.maxPoints }, year) : null;

  const save = async () => {
    if (!result.startingLevel || busy) return;
    setBusy(true);
    try {
      const performedAt = new Date().toISOString();
      for (const item of result.items) {
        await getRepo().createRecord("fitnessTests", userId, { testId: item.test, performedAt, value: item.value, unit: FITNESS_TESTS[item.test].unit });
      }
      await saveLevel(userId, { tested: result.startingLevel, testedOn: today, points: result.totalPoints, max: result.maxPoints });
      toast.show({ tone: "success", message: t("level.saved") });
      setShown(false);
      setValues({ pushups: "", plank: "", bw_squat: "", walk_6min: "" });
    } catch {
      toast.show({ tone: "danger", message: t("level.saveError") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl" data-testid="level-screen">
      <BackLink href="/coach" label={t("nav.coach")} />
      <PageHeader title={t("level.title")}>
        <p className="mt-1 text-muted">{t("level.subtitle")}</p>
      </PageHeader>

      <section className="mb-4 rounded-xl bg-sunken p-4" data-testid="level-current" data-level={current.level ?? "none"}>
        <div className="flex items-center gap-2">
          <Gauge className="size-5 shrink-0 text-muted" aria-hidden="true" />
          <p className="font-bold">{current.level ? t("level.current", { level: t(LEVEL_KEY[current.level]) }) : t("level.current.none")}</p>
        </div>
        <p className="mt-1 text-sm text-muted">
          {current.stored
            ? t("level.current.tested", { date: date(dateForDisplay(current.stored.testedOn), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }), points: current.stored.points, max: current.stored.max })
            : current.level
              ? t("level.current.stated")
              : null}
        </p>
      </section>

      {blocked ? (
        <p className="flex gap-2 rounded-xl border border-border p-4" data-testid="level-blocked">
          <ShieldAlert className="mt-0.5 size-5 shrink-0 text-muted" aria-hidden="true" />
          <span>{t(minor ? "level.blocked.minor" : "level.blocked.pregnancy")}</span>
        </p>
      ) : (
        <>
          <p className="mb-4 flex gap-2 rounded-xl border border-border p-3 text-sm">
            <ShieldAlert className="mt-0.5 size-5 shrink-0 text-muted" aria-hidden="true" />
            <span>{t("level.safety")}</span>
          </p>

          <Stagger as="ol" className="flex flex-col gap-3">
            {TESTS.map(({ kind, max }, i) => {
              const unit = t(`level.unit.${FITNESS_TESTS[kind].unit}`);
              return (
                <li key={kind} className="plate rounded-xl p-4">
                  <div className="flex items-baseline gap-2">
                    <span className="font-display text-lg font-bold text-subtle">
                      <Num value={i + 1} />
                    </span>
                    <h2 className="font-sans text-base font-bold">{t(`level.test.${kind}`)}</h2>
                  </div>
                  <p className="mt-1 text-sm text-muted">{t(`level.test.${kind}.how`)}</p>
                  <Input
                    className="mt-3"
                    label={t("level.include", { name: t(`level.test.${kind}`) })}
                    hideLabel
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={max}
                    step={1}
                    placeholder={t("level.skip")}
                    value={values[kind]}
                    error={invalid.includes(kind) ? t("level.invalid", { max }) : undefined}
                    trailing={<span className="px-3 text-sm text-muted">{unit}</span>}
                    onChange={(e) => {
                      setValues((v) => ({ ...v, [kind]: e.target.value }));
                      setShown(false);
                    }}
                    data-testid={`level-input-${kind}`}
                  />
                </li>
              );
            })}
          </Stagger>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted" data-testid="level-count">
              {t("level.done.count", { done: doneCount })}
            </p>
            <Button size="lg" onClick={() => setShown(true)} disabled={doneCount === 0 || invalid.length > 0} data-testid="level-calc">
              {t("level.calc")}
            </Button>
          </div>

          {shown && (
            <section aria-live="polite" className="mt-4 rounded-xl border border-border-strong bg-surface p-4" data-testid="level-result" data-level={result.startingLevel ?? "incomplete"} data-points={result.totalPoints}>
              <h2 className="font-display text-xl font-bold">{t("level.result.title")}</h2>
              <ReasonLine reason={result.reason} className="mt-2" />
              <ul className="mt-3 flex flex-wrap gap-2">
                {result.items.map((item) => (
                  <li key={item.test}>
                    <Tag tone={item.points === 2 ? "success" : item.points === 1 ? "info" : "neutral"}>{t("level.result.points", { name: t(`level.test.${item.test}`), points: item.points })}</Tag>
                  </li>
                ))}
              </ul>
              {result.startingLevel && applied && (
                <>
                  <p className="mt-3 font-medium" data-testid="level-applied" data-level={applied}>
                    {t("level.result.applied", { level: t(LEVEL_KEY[applied]) })}
                  </p>
                  {applied !== result.startingLevel && <p className="text-sm text-muted">{t("level.result.conservative")}</p>}
                  <p className="mt-1 text-sm text-muted">{t("level.records.note")}</p>
                  <Button className="mt-3" size="lg" loading={busy} onClick={() => void save()} data-testid="level-save">
                    {t("level.save")}
                  </Button>
                </>
              )}
            </section>
          )}
          <p className="mt-4 text-sm text-subtle">{t("level.retest")}</p>
        </>
      )}
    </div>
  );
}
