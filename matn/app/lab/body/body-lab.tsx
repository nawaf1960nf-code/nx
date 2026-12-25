"use client";

import dynamic from "next/dynamic";
import { useCallback, useMemo, useState } from "react";
import { Button, SegmentedControl, Toggle } from "@/components/ui";
import type { BodyRenderMode, FallbackReason } from "@/components/body/body-capability";
import type { BodySceneStats } from "@/components/body/body-scene";
import { MUSCLE_NAMES } from "@/components/body/muscle-names";
import type { MuscleId, Sex } from "@/lib/domain/types";
import { translate, type Vars } from "@/lib/i18n/core";
import { Num, useT } from "@/lib/i18n/react";
import { bodyLabMessages } from "./messages";

// العارض يعتمد على المتصفح من أول رسم (WebGL وقياس الجهاز): لا يُرسم على السيرفر.
const BodyViewer = dynamic(() => import("@/components/body/body-viewer"), { ssr: false });

type Demo = "select" | "exercise" | "heat";

const EXERCISE = { primary: ["chest"], secondary: ["front_delts", "triceps"] } as const satisfies { primary: MuscleId[]; secondary: MuscleId[] };
const HEAT: Partial<Record<MuscleId, number>> = { chest: 0.9, quads: 0.7, lats: 0.55, glutes: 0.45, biceps: 0.3, calves: 0.2, abs: 0.6, hamstrings: 0.8 };

export function BodyLab() {
  const { voice, locale } = useT();
  const t = useCallback((key: keyof typeof bodyLabMessages, vars?: Vars) => translate(bodyLabMessages, voice, key, vars), [voice]);
  const [sex, setSex] = useState<Sex>("male");
  const [demo, setDemo] = useState<Demo>("select");
  const [selected, setSelected] = useState<MuscleId[]>([]);
  const [renderMode, setRenderMode] = useState<"auto" | BodyRenderMode>("auto");
  const [showList, setShowList] = useState(false);
  const [mode, setMode] = useState<{ mode: BodyRenderMode; reason?: FallbackReason } | null>(null);
  const [stats, setStats] = useState<BodySceneStats | null>(null);
  const [frameMs, setFrameMs] = useState<number | null>(null);

  const toggle = useCallback((id: MuscleId) => setSelected((prev) => (prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id])), []);
  const onModeChange = useCallback((next: BodyRenderMode, reason?: FallbackReason) => setMode({ mode: next, reason }), []);
  const highlight = useMemo(() => (demo === "exercise" ? EXERCISE : undefined), [demo]);

  return (
    <main id="main" tabIndex={-1} className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-4 px-4 pt-[calc(var(--safe-top)+1rem)] pb-[calc(var(--safe-bottom)+2rem)] outline-none">
      <header>
        <h1 className="text-2xl font-extrabold">{t("title")}</h1>
        <p className="mt-1 text-sm text-muted">{t("intro")}</p>
      </header>

      <SegmentedControl<Sex>
        label={t("sex")}
        value={sex}
        onChange={setSex}
        options={[
          { value: "male", label: t("sex.male") },
          { value: "female", label: t("sex.female") },
        ]}
      />

      <BodyViewer
        sex={sex}
        mode={renderMode}
        selected={demo === "select" ? selected : []}
        onToggle={demo === "select" ? toggle : undefined}
        highlight={highlight}
        heat={demo === "heat" ? HEAT : undefined}
        list={showList ? "visible" : "sr-only"}
        onModeChange={onModeChange}
        onReady={setStats}
        onFrameTime={setFrameMs}
        className="h-[58dvh] min-h-[22rem] rounded-xl bg-surface p-2"
      />

      <SegmentedControl<Demo>
        label={t("demo")}
        value={demo}
        onChange={setDemo}
        options={[
          { value: "select", label: t("demo.select") },
          { value: "exercise", label: t("demo.exercise") },
          { value: "heat", label: t("demo.heat") },
        ]}
      />
      {demo === "exercise" && <p className="text-sm text-muted">{t("demo.exercise.note")}</p>}
      {demo === "heat" && <p className="text-sm text-muted">{t("demo.heat.note")}</p>}

      {demo === "select" && (
        <section aria-live="polite" className="rounded-lg border border-border p-3">
          <h2 className="text-sm font-bold text-muted">{t("selected")}</h2>
          <p data-testid="selected-muscles" data-ids={selected.join(",")} className="mt-1 min-h-[1.5rem]">
            {selected.length ? selected.map((id) => MUSCLE_NAMES[id][locale]).join("، ") : <span className="text-subtle">{t("selected.none")}</span>}
          </p>
          {selected.length > 0 && (
            <Button variant="ghost" size="md" className="mt-1" onClick={() => setSelected([])}>
              {t("clear")}
            </Button>
          )}
        </section>
      )}

      <SegmentedControl<"auto" | BodyRenderMode>
        label={t("render")}
        value={renderMode}
        onChange={setRenderMode}
        options={[
          { value: "auto", label: t("render.auto") },
          { value: "3d", label: t("render.3d") },
          { value: "2d", label: t("render.2d") },
        ]}
      />
      <Toggle label={t("showList")} checked={showList} onChange={setShowList} />

      <section className="rounded-lg border border-border p-3 text-sm" data-testid="body-stats">
        <h2 className="font-bold text-muted">{t("stats")}</h2>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-muted">{t("stats.mode")}</dt>
          <dd data-testid="stat-mode" dir="ltr" className="text-start">
            {mode?.mode ?? "…"}
          </dd>
          {mode?.reason && (
            <>
              <dt className="text-muted">{t("stats.reason")}</dt>
              <dd data-testid="stat-reason" dir="ltr" className="text-start">
                {mode.reason}
              </dd>
            </>
          )}
          {mode?.mode === "3d" && stats && (
            <>
              <dt className="text-muted">{t("stats.triangles")}</dt>
              <dd data-testid="stat-triangles">
                <Num value={stats.triangles} />
              </dd>
              <dt className="text-muted">{t("stats.drawCalls")}</dt>
              <dd data-testid="stat-drawcalls">
                <Num value={stats.drawCalls} />
              </dd>
              <dt className="text-muted">{t("stats.load")}</dt>
              <dd>
                <Num value={Math.round(stats.loadMs)} /> {t("stats.ms")}
              </dd>
              <dt className="text-muted">{t("stats.frame")}</dt>
              <dd data-testid="stat-frame">
                {frameMs === null ? (
                  <span className="text-subtle">{t("stats.pending")}</span>
                ) : (
                  <>
                    <Num value={Math.round(frameMs * 10) / 10} /> {t("stats.ms")} (<Num value={Math.round(1000 / frameMs)} /> {t("stats.fps")})
                  </>
                )}
              </dd>
            </>
          )}
        </dl>
      </section>
    </main>
  );
}
