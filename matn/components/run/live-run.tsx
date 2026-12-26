"use client";

import { Flag, MapPin, Pause, Play, Square } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Card, Dialog, Input, SegmentedControl, Toggle } from "@/components/ui";
import { getRepo } from "@/lib/db";
import { useT } from "@/lib/i18n/react";
import { elapsedMs, finishRun, GPS_INITIAL, gpsPause, gpsStep, isPaused, lapRun, pauseRun, resumeRun, startRun, type CardioActivity, type GpsState, type LiveRun } from "@/lib/run";
import { parseInteger } from "@/lib/units";
import { useNow, useWakeLock } from "@/lib/workout/hooks";
import { formatClock } from "@/lib/workout/timer";
import { ACTIVITY_LABEL, type LiveResult } from "./run-save-sheet";
import type { RunFmt } from "./use-run-data";

interface Stored {
  run: LiveRun;
  activity: CardioActivity;
  lapM: number | null;
}
const liveKey = (userId: string) => `run:live:${userId}`;

function isStored(v: unknown): v is Stored {
  if (typeof v !== "object" || v === null) return false;
  const s = v as Partial<Stored>;
  return typeof s.run === "object" && s.run !== null && typeof s.run.startedAt === "number" && Array.isArray(s.run.laps) && typeof s.activity === "string";
}

type GpsAvailability = "checking" | "available" | "hidden";

/**
 * هل نعرض خيار GPS؟ فقط إذا المتصفح يدعمه في سياق آمن ولم يُحجب (بسياسة الموقع أو برفض سابق).
 * غير ذلك: الخيار لا يظهر إطلاقًا.
 */
function useGpsAvailability(): GpsAvailability {
  const [state, setState] = useState<GpsAvailability>("checking");
  useEffect(() => {
    let cancelled = false;
    const set = (v: GpsAvailability) => {
      if (!cancelled) setState(v);
    };
    if (!("geolocation" in navigator) || !window.isSecureContext) {
      set("hidden");
      return;
    }
    const perms = navigator.permissions;
    if (!perms?.query) {
      // سفاري القديم بلا Permissions API: نعرض الخيار، والرفض عند الطلب يخفيه.
      set("available");
      return;
    }
    perms
      .query({ name: "geolocation" })
      .then((status) => set(status.state === "denied" ? "hidden" : "available"))
      .catch(() => set("hidden"));
    return () => {
      cancelled = true;
    };
  }, []);
  return state;
}

/** المؤقت الحي: يبدأ، يتوقف مؤقتًا، يسجّل لفات، وينتهي بورقة الحفظ. حالته طوابع زمنية محفوظة محليًا. */
export function LiveRunPanel({ userId, fmt, onFinish }: { userId: string; fmt: RunFmt; onFinish: (result: LiveResult) => void }) {
  const { t } = useT();
  const [stored, setStored] = useState<Stored | null | undefined>(undefined);
  const [activity, setActivity] = useState<CardioActivity>("run");
  const [lapText, setLapText] = useState("");
  const [lapError, setLapError] = useState<string | undefined>(undefined);
  const [useGps, setUseGps] = useState(false);
  const [gpsBlocked, setGpsBlocked] = useState(false);
  const [gps, setGps] = useState<GpsState>(GPS_INITIAL);
  const gpsRef = useRef<GpsState>(GPS_INITIAL);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const availability = useGpsAvailability();
  const run = stored?.run ?? null;
  const running = run !== null && !isPaused(run);
  const now = useNow(running, 250);
  useWakeLock(running);

  useEffect(() => {
    let cancelled = false;
    void getRepo()
      .db.meta.get(liveKey(userId))
      .then((row) => {
        if (!cancelled) setStored(isStored(row?.value) ? row.value : null);
      })
      .catch(() => {
        if (!cancelled) setStored(null);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const persist = useCallback(
    (next: Stored | null) => {
      setStored(next);
      const meta = getRepo().db.meta;
      // أفضل جهد: فشل الحفظ لا يوقف المؤقت (الحالة باقية في الذاكرة).
      const write: Promise<unknown> = next ? meta.put({ key: liveKey(userId), value: next }) : meta.delete(liveKey(userId));
      void write.catch(() => {});
    },
    [userId],
  );

  const gpsOn = useGps && !gpsBlocked && availability === "available";
  // مراقبة الموقع أثناء الجري فقط. النقاط تُفلتر في الذاكرة ولا تُحفظ ولا تُرسل: نحتفظ بمجموع الأمتار وحده.
  useEffect(() => {
    if (!gpsOn || !running) return;
    const mode = stored?.activity === "bike" ? "bike" : "foot";
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        gpsRef.current = gpsStep(gpsRef.current, { lat: pos.coords.latitude, lon: pos.coords.longitude, accuracyM: pos.coords.accuracy, at: pos.timestamp }, mode);
        setGps(gpsRef.current);
      },
      (err) => {
        // رفض الإذن أو حجب الميزة: الخيار يختفي والمؤقت يكمل.
        if (err.code === err.PERMISSION_DENIED) setGpsBlocked(true);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
    return () => {
      navigator.geolocation.clearWatch(id);
      gpsRef.current = gpsPause(gpsRef.current);
    };
  }, [gpsOn, running, stored?.activity]);

  if (stored === undefined) return null;

  const start = () => {
    let lapM: number | null = null;
    if (lapText.trim() !== "") {
      lapM = parseInteger(lapText);
      if (lapM === null || lapM < 50 || lapM > 50_000) {
        setLapError(t("run.live.lap.error"));
        return;
      }
    }
    setLapError(undefined);
    gpsRef.current = GPS_INITIAL;
    setGps(GPS_INITIAL);
    persist({ run: startRun(Date.now()), activity, lapM });
  };

  if (!stored || !run) {
    return (
      <Card title={t("run.live.title")} data-testid="run-live-setup">
        <p className="text-muted">{t("run.live.body")}</p>
        <div className="mt-4 flex flex-col gap-4">
          <SegmentedControl<CardioActivity>
            label={t("run.activity")}
            value={activity}
            onChange={setActivity}
            options={(["run", "walk", "bike", "row"] as const).map((a) => ({ value: a, label: t(ACTIVITY_LABEL[a]) }))}
          />
          <Input label={t("run.live.lap")} hint={t("run.live.lap.hint")} inputMode="numeric" dir="ltr" autoComplete="off" value={lapText} onChange={(e) => setLapText(e.target.value)} error={lapError} className="max-w-xs" data-testid="run-live-lap-length" />
          {availability === "available" && !gpsBlocked && (
            <div data-testid="run-gps-option">
              <Toggle label={t("run.gps")} hint={t("run.gps.hint")} checked={useGps} onChange={setUseGps} />
            </div>
          )}
          <Button size="lg" iconStart={<Play />} onClick={start} data-testid="run-live-start">
            {t("run.live.start")}
          </Button>
        </div>
      </Card>
    );
  }

  const total = elapsedMs(run, now);
  const lapMs = total - run.lapStartMs;
  const gpsTotal = gpsOn ? gps.distanceM : null;
  const knownM = run.laps.reduce((s, l) => s + (l.distanceM ?? 0), 0);
  const liveM = gpsTotal ?? (stored.lapM !== null ? knownM : null);

  const lap = () => persist({ ...stored, run: lapRun(run, Date.now(), { fixedM: gpsOn ? null : stored.lapM, gpsTotalM: gpsTotal }) });
  const toggle = () => persist({ ...stored, run: running ? pauseRun(run, Date.now()) : resumeRun(run, Date.now()) });
  const finish = () => {
    const at = Date.now();
    // مع طول لفة ثابت وبلا GPS: الجزء الأخير بعد آخر لفة مسافته غير معروفة، فتُسأل المسافة الكلية في ورقة الحفظ.
    const finished = finishRun(run, at, { gpsTotalM: gpsTotal });
    persist(null);
    onFinish({ activity: stored.activity, startedAt: new Date(run.startedAt).toISOString(), finished, source: gpsOn ? "gps" : "timer" });
  };

  return (
    <Card data-testid="run-live" data-running={running}>
      <div className="flex flex-col items-center gap-1 text-center">
        <span className="text-sm text-muted">{t(ACTIVITY_LABEL[stored.activity])}</span>
        <bdi dir="ltr" role="timer" aria-label={t("run.duration")} className="font-display text-6xl font-extrabold tabular-nums" data-testid="run-live-clock">
          {formatClock(Math.floor(total / 1000))}
        </bdi>
        <p className="text-muted">
          {t("run.live.currentLap", { n: run.laps.length + 1 })} <bdi dir="ltr" className="tabular-nums" data-testid="run-live-lap-clock">{formatClock(Math.floor(lapMs / 1000))}</bdi>
        </p>
        {liveM !== null && (
          <p className="font-display text-xl font-bold" data-testid="run-live-distance">
            <bdi dir="ltr">{fmt.distance(liveM)}</bdi> {fmt.unitLabel}
          </p>
        )}
        {!running && <p className="font-medium text-info">{t("run.live.paused")}</p>}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2">
        <Button variant="secondary" size="lg" iconStart={<Flag />} onClick={lap} disabled={!running} data-testid="run-live-lap">
          {t("run.live.lapAction")}
        </Button>
        <Button variant="secondary" size="lg" iconStart={running ? <Pause /> : <Play />} onClick={toggle} data-testid="run-live-toggle">
          {t(running ? "run.live.pause" : "run.live.resume")}
        </Button>
        <Button size="lg" iconStart={<Square />} onClick={finish} data-testid="run-live-finish">
          {t("run.live.finish")}
        </Button>
      </div>
      {gpsOn && (
        <p className="mt-3 flex items-start gap-2 text-sm text-muted" data-testid="run-gps-note">
          <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {t("run.gps.note")}
        </p>
      )}
      {run.laps.length > 0 && (
        <ol className="mt-3 flex flex-col divide-y divide-border" data-testid="run-live-laps">
          {run.laps.map((l, i) => (
            <li key={i} className="flex items-center justify-between gap-3 py-2">
              <span className="text-muted">{t("run.lap", { n: i + 1 })}</span>
              <span className="flex items-center gap-3">
                {l.distanceM !== null && (
                  <span>
                    <bdi dir="ltr">{fmt.distance(l.distanceM)}</bdi> {fmt.unitLabel}
                  </span>
                )}
                <bdi dir="ltr" className="font-display font-bold tabular-nums">{formatClock(Math.round(l.durationMs / 1000))}</bdi>
              </span>
            </li>
          ))}
        </ol>
      )}
      <div className="mt-3">
        <Button variant="ghost" size="md" onClick={() => setConfirmDiscard(true)} data-testid="run-live-discard">
          {t("run.live.discard")}
        </Button>
      </div>
      <Dialog
        open={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        title={t("run.live.discard.title")}
        description={t("run.live.discard.body")}
        alert
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirmDiscard(false)}>
              {t("action.cancel")}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirmDiscard(false);
                persist(null);
              }}
              data-testid="run-live-discard-confirm"
            >
              {t("run.live.discard")}
            </Button>
          </>
        }
      />
    </Card>
  );
}
