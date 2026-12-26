"use client";

import { useMemo, useState } from "react";
import { Button, Input, SegmentedControl, Sheet, Toggle, useToast } from "@/components/ui";
import { getRepo } from "@/lib/db";
import type { MessageKey } from "@/lib/i18n";
import { Num, useT } from "@/lib/i18n/react";
import { bestTimeForDistance, newBestsIn, saveRun, toMeters, validateRun, type CardioActivity, type CardioEntry, type FinishedRun, type Segment } from "@/lib/run";
import { parseDecimal, parseInteger } from "@/lib/units";
import { isValidISODate } from "@/lib/workout/dates";
import { formatClock } from "@/lib/workout/timer";
import { toLocalDate, type RunData, type RunFmt } from "./use-run-data";

export const ACTIVITY_LABEL: Record<CardioActivity, MessageKey> = { run: "run.activity.run", walk: "run.activity.walk", bike: "run.activity.bike", row: "run.activity.row" };
export const PB_LABEL: Record<number, MessageKey> = { 1000: "run.pb.1k", 3000: "run.pb.3k", 5000: "run.pb.5k", 10000: "run.pb.10k" };

export interface LiveResult {
  activity: CardioActivity;
  startedAt: string;
  finished: FinishedRun;
  source: "timer" | "gps";
}

/**
 * أجزاء جلسة المؤقت كما قيست. إذا كانت اللفات بطول ثابت والجزء الأخير وحده بلا مسافة،
 * فمسافته = المسافة الكلية التي أدخلها المستخدم − مجموع اللفات (حساب لا تخمين). غير ذلك null (جزء واحد).
 */
function liveSegments(live: LiveResult | null, measured: number | null, totalM: number): Segment[] | null {
  if (!live) return null;
  const segs = live.finished.segments;
  if (measured !== null) return totalM === measured ? segs.map((s) => ({ distanceM: s.distanceM ?? 0, durationSec: s.durationSec })) : null;
  const head = segs.slice(0, -1);
  if (head.length === 0 || head.some((s) => s.distanceM === null)) return null;
  const known = head.reduce((sum, s) => sum + (s.distanceM ?? 0), 0);
  if (totalM < known) return null;
  return [...head.map((s) => ({ distanceM: s.distanceM ?? 0, durationSec: s.durationSec })), { distanceM: totalM - known, durationSec: segs[segs.length - 1].durationSec }];
}

/** ورقة حفظ جلسة: يدوية (كل الحقول) أو بعد المؤقت الحي (الزمن ثابت كما قيس). */
export function RunSaveSheet({ data, fmt, live, onClose, onSaved }: { data: RunData; fmt: RunFmt; live: LiveResult | null; onClose: () => void; onSaved: () => void }) {
  const { t } = useT();
  const toast = useToast();
  const measured = useMemo(() => {
    if (!live) return null;
    const known = live.finished.segments.every((s) => s.distanceM !== null);
    const total = live.finished.segments.reduce((sum, s) => sum + (s.distanceM ?? 0), 0);
    return known && total > 0 ? total : null;
  }, [live]);

  const [activity, setActivity] = useState<CardioActivity>(live?.activity ?? "run");
  const [date, setDate] = useState<string>(data.today);
  const [distance, setDistance] = useState(measured !== null ? fmt.distance(measured) : "");
  const [hours, setHours] = useState("");
  const [minutes, setMinutes] = useState("");
  const [seconds, setSeconds] = useState("");
  const [hr, setHr] = useState("");
  const [rpe, setRpe] = useState("");
  const [asProgram, setAsProgram] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<"date" | "distance" | "duration" | "hr" | "rpe", string>>>({});
  const [busy, setBusy] = useState(false);

  const durationSec = useMemo(() => {
    if (live) return live.finished.durationSec;
    const parts = [hours, minutes, seconds].map((v) => (v.trim() === "" ? 0 : parseInteger(v)));
    if (parts.some((p) => p === null || (p as number) < 0)) return null;
    const [h, m, s] = parts as number[];
    return h * 3600 + m * 60 + s;
  }, [live, hours, minutes, seconds]);
  const distanceM = useMemo(() => {
    // مسافة قيست (GPS أو لفات بطول ثابت) ولم يغيّرها المستخدم: تبقى بدقتها.
    if (measured !== null && distance === fmt.distance(measured)) return measured;
    const v = parseDecimal(distance);
    return v === null ? null : Math.round(toMeters(v, data.distanceUnit));
  }, [distance, measured, fmt, data.distanceUnit]);

  const pace = distanceM && durationSec ? fmt.pace(distanceM, durationSec) : null;
  const speed = distanceM && durationSec ? fmt.speed(distanceM, durationSec) : null;
  const canCountProgram = data.aerobic !== null && !data.aerobic.done && (activity === "run" || activity === "walk");

  const save = async () => {
    const next: typeof errors = {};
    if (!live && (!isValidISODate(date) || date > data.today)) next.date = t("run.error.date");
    const avgHr = hr.trim() === "" ? null : parseInteger(hr);
    const effort = rpe.trim() === "" ? null : parseInteger(rpe);
    for (const e of validateRun({ distanceM, durationSec, avgHr: hr.trim() === "" ? null : (avgHr ?? -1), rpe: rpe.trim() === "" ? null : (effort ?? -1) })) {
      next[e.field] = t(`run.error.${e.field}` as MessageKey);
    }
    setErrors(next);
    if (Object.keys(next).length > 0 || distanceM === null || durationSec === null) return;
    setBusy(true);
    try {
      let startedAt: string;
      if (live) startedAt = live.startedAt;
      else if (date === data.today) startedAt = new Date(Date.now() - durationSec * 1000).toISOString();
      else {
        const [y, m, d] = date.split("-").map(Number);
        startedAt = new Date(y, m - 1, d, 12).toISOString();
      }
      const segments = liveSegments(live, measured, distanceM) ?? [{ distanceM, durationSec }];
      const program = asProgram && canCountProgram && data.aerobic ? { programId: data.aerobic.programId, dayId: data.aerobic.dayId, weekIndex: data.aerobic.week, itemId: data.aerobic.itemId } : null;
      const { sessionId } = await saveRun(getRepo(), { userId: data.userId, activity, title: t(ACTIVITY_LABEL[activity]), startedAt, segments, avgHr, rpe: effort, source: live?.source ?? "manual", program });
      const entry: CardioEntry = { sessionId, activity, startedAt, date: toLocalDate(startedAt), distanceM: segments.reduce((s, x) => s + x.distanceM, 0), durationSec, segments, avgHr, rpe: effort, source: live?.source ?? "manual", programDay: program !== null };
      const bests = activity === "run" ? newBestsIn([entry, ...data.entries], sessionId) : [];
      const best = bests.at(-1);
      toast.show({
        tone: "success",
        message: best !== undefined ? t("run.saved.pb", { distance: t(PB_LABEL[best]), time: formatClock(bestTimeForDistance(entry, best) ?? 0) }) : t("run.saved"),
      });
      onSaved();
    } catch {
      toast.show({ tone: "danger", message: t("run.saveError") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={t(live ? "run.finish.title" : "run.log.title")}
      description={live ? t("run.finish.body") : undefined}
      footer={
        <Button size="lg" fullWidth loading={busy} onClick={() => void save()} data-testid="run-save">
          {busy ? t("action.saving") : t("run.save")}
        </Button>
      }
    >
      <div className="flex flex-col gap-4" data-testid="run-form">
        {!live && (
          <SegmentedControl<CardioActivity>
            label={t("run.activity")}
            value={activity}
            onChange={setActivity}
            options={(["run", "walk", "bike", "row"] as const).map((a) => ({ value: a, label: t(ACTIVITY_LABEL[a]) }))}
          />
        )}
        {!live && <Input label={t("run.date")} type="date" max={data.today} value={date} onChange={(e) => setDate(e.target.value)} error={errors.date} data-testid="run-date" />}
        {live && (
          <p className="rounded-lg bg-sunken px-4 py-3">
            <span className="block text-sm text-muted">{t("run.duration")}</span>
            <bdi dir="ltr" className="font-display text-2xl font-bold tabular-nums" data-testid="run-final-time">
              {formatClock(live.finished.durationSec)}
            </bdi>
          </p>
        )}
        <Input
          label={t("run.distance", { unit: fmt.unitLabel })}
          inputMode="decimal"
          dir="ltr"
          autoComplete="off"
          value={distance}
          onChange={(e) => setDistance(e.target.value)}
          error={errors.distance}
          hint={live ? t(measured !== null ? "run.distance.measured" : "run.distance.needed") : undefined}
          data-testid="run-distance"
        />
        {!live && (
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">{t("run.duration")}</legend>
            <div dir="ltr" className="grid grid-cols-3 gap-2">
              <Input label={t("run.hours")} inputMode="numeric" dir="ltr" autoComplete="off" value={hours} onChange={(e) => setHours(e.target.value)} data-testid="run-hours" />
              <Input label={t("run.minutes")} inputMode="numeric" dir="ltr" autoComplete="off" value={minutes} onChange={(e) => setMinutes(e.target.value)} data-testid="run-minutes" />
              <Input label={t("run.seconds")} inputMode="numeric" dir="ltr" autoComplete="off" value={seconds} onChange={(e) => setSeconds(e.target.value)} data-testid="run-seconds" />
            </div>
            {errors.duration && (
              <p role="alert" className="mt-1.5 text-sm text-danger" data-testid="run-duration-error">
                {errors.duration}
              </p>
            )}
          </fieldset>
        )}
        {pace !== null && speed !== null && (
          <dl className="grid grid-cols-2 gap-3 rounded-lg bg-sunken px-4 py-3" data-testid="run-preview">
            <div>
              <dt className="text-sm text-muted">{t("run.pace", { unit: fmt.unitLabel })}</dt>
              <dd className="font-display text-xl font-bold">
                <bdi dir="ltr" data-testid="run-preview-pace">{pace}</bdi>
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted">{t("run.speed", { unit: fmt.unitLabel })}</dt>
              <dd className="font-display text-xl font-bold">
                <bdi dir="ltr" data-testid="run-preview-speed">{speed}</bdi>
              </dd>
            </div>
          </dl>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Input label={t("run.hr")} inputMode="numeric" dir="ltr" autoComplete="off" value={hr} onChange={(e) => setHr(e.target.value)} error={errors.hr} data-testid="run-hr" />
          <Input label={t("run.rpe")} inputMode="numeric" dir="ltr" autoComplete="off" value={rpe} onChange={(e) => setRpe(e.target.value)} error={errors.rpe} data-testid="run-rpe" />
        </div>
        <p className="text-sm text-muted">{t("run.optional.hint")}</p>
        {canCountProgram && data.aerobic && (
          <Toggle label={t("run.program.count")} hint={<>{t("run.program.count.hint")} <Num value={data.aerobic.week} /></>} checked={asProgram} onChange={setAsProgram} />
        )}
      </div>
    </Sheet>
  );
}
