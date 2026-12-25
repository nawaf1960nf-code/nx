"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { SegmentedControl } from "@/components/ui";
import type { MuscleId } from "@/lib/domain/types";
import { detectBodyRenderMode, rememberSlowDevice, wasSlowDevice, type BodyRenderMode, type FallbackReason } from "./body-capability";
import { useBodyColors } from "./body-colors";
import { useBodyT } from "./body-messages";
import type { BodySceneStats } from "./body-scene";
import type { BodyColors, BodySide, BodyViewProps } from "./body-types";
import { MuscleList } from "./muscle-list";

// المشهد (three + fiber + drei) والرسم البديل يُحمَّلان عند الحاجة فقط، كلٌّ في حزمته.
const BodyScene = dynamic(() => import("./body-scene"), { ssr: false });
const BodyFallback2D = dynamic(() => import("./body-fallback-2d"), { ssr: false });

export interface BodyViewerProps extends BodyViewProps {
  /** auto: ثلاثي الأبعاد إن أمكن وإلا البديل. 3d/2d: إجبار (للمعمل والاختبارات). */
  mode?: "auto" | BodyRenderMode;
  /** ألوان تغلب رموز التصميم. */
  colors?: Partial<BodyColors>;
  /** الجهة الابتدائية. */
  initialSide?: BodySide;
  /** قائمة العضلات النصية: مخفية لقارئ الشاشة (الافتراضي)، ظاهرة، أو بدونها. */
  list?: "sr-only" | "visible" | "none";
  /** أزرار أمام/خلف. */
  showSideControl?: boolean;
  className?: string;
  onModeChange?: (mode: BodyRenderMode, reason?: FallbackReason) => void;
  onReady?: (stats: BodySceneStats) => void;
  onFrameTime?: (ms: number) => void;
}

const EMPTY: readonly MuscleId[] = [];

function subscribeMotion(onChange: () => void): () => void {
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function initialMode(mode: BodyViewerProps["mode"]): { mode: BodyRenderMode; reason?: FallbackReason } {
  if (mode === "2d") return { mode: "2d", reason: "forced" };
  if (mode === "3d") return { mode: "3d" };
  if (wasSlowDevice()) return { mode: "2d", reason: "slow" };
  return detectBodyRenderMode();
}

/**
 * عارض الجسم: مجسم ثلاثي الأبعاد قابل للتدوير والاختيار، مع بديل مسطّح تلقائي وقائمة نصية للعضلات.
 * يُستورد من الصفحة بـ next/dynamic و ssr:false (يعتمد على المتصفح من أول رسم).
 */
export default function BodyViewer({
  sex,
  highlight,
  selected = EMPTY,
  onToggle,
  heat,
  interactive = true,
  mode = "auto",
  colors: colorOverride,
  initialSide = "front",
  list = "sr-only",
  showSideControl = true,
  className,
  onModeChange,
  onReady,
  onFrameTime,
}: BodyViewerProps) {
  const { t } = useBodyT();
  const wrapper = useRef<HTMLDivElement | null>(null);
  const colors = useBodyColors(wrapper, colorOverride);
  const reducedMotion = useSyncExternalStore(
    subscribeMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );

  // القرار الابتدائي + أي تراجع لاحق (فشل تحميل، بطء، فقدان السياق). تغيير mode من الأب يعيد القرار.
  const [decision, setDecision] = useState(() => ({ forMode: mode, ...initialMode(mode) }));
  const current = decision.forMode === mode ? decision : { forMode: mode, ...initialMode(mode) };
  if (current !== decision) setDecision(current);

  const [view, setView] = useState<{ side: BodySide; nonce: number }>({ side: initialSide, nonce: 0 });
  const [ready, setReady] = useState(false);

  const modeChange = useRef(onModeChange);
  useEffect(() => {
    modeChange.current = onModeChange;
  });
  useEffect(() => {
    modeChange.current?.(current.mode, current.reason);
  }, [current.mode, current.reason]);

  const fail = useCallback(
    (reason: FallbackReason) => {
      if (reason === "slow") {
        if (mode !== "auto") return; // عند الإجبار على الثلاثي لا نتراجع بسبب البطء
        rememberSlowDevice();
      }
      setDecision({ forMode: mode, mode: "2d", reason });
    },
    [mode],
  );

  const handleReady = useCallback(
    (stats: BodySceneStats) => {
      setReady(true);
      onReady?.(stats);
    },
    [onReady],
  );

  const is3d = current.mode === "3d";
  const sideLabel = view.side === "front" ? t("body.view.front") : t("body.view.back");

  return (
    <div
      ref={wrapper}
      data-body-viewer={current.mode}
      data-body-reason={current.reason}
      data-body-ready={is3d ? ready : true}
      className={["relative flex min-h-0 flex-col", className ?? ""].join(" ")}
    >
      <div className="relative min-h-0 flex-1">
        {is3d ? (
          <>
            <BodyScene
              sex={sex}
              colors={colors}
              highlight={highlight}
              selected={selected}
              heat={heat}
              onToggle={onToggle}
              interactive={interactive}
              viewRequest={view}
              reducedMotion={reducedMotion}
              skipSpeedCheck={mode === "3d"}
              label={interactive ? t("body.canvas.label") : t("body.canvas.labelStatic")}
              onReady={handleReady}
              onFail={fail}
              onFrameTime={onFrameTime}
            />
            {!ready && (
              <p role="status" className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-muted">
                {t("body.loading")}
              </p>
            )}
          </>
        ) : (
          <BodyFallback2D
            sex={sex}
            side={view.side}
            colors={colors}
            highlight={highlight}
            selected={selected}
            heat={heat}
            onToggle={onToggle}
            interactive={interactive}
            label={t("body.flat.label", { side: sideLabel })}
            className="absolute inset-0 size-full"
          />
        )}
        {list !== "none" && list !== "visible" && <MuscleList selected={selected} highlight={highlight} onToggle={interactive ? onToggle : undefined} mode="sr-only" />}
      </div>

      {!is3d && current.reason !== "forced" && <p className="px-2 pt-1 text-center text-xs text-subtle">{t("body.fallback.note")}</p>}

      {showSideControl && (
        <SegmentedControl<BodySide>
          label={t("body.view.label")}
          value={view.side}
          onChange={(side) => setView((prev) => ({ side, nonce: prev.nonce + 1 }))}
          options={[
            { value: "front", label: t("body.view.front") },
            { value: "back", label: t("body.view.back") },
          ]}
          className="mx-auto mt-2 w-full max-w-[16rem]"
        />
      )}

      {list === "visible" && <MuscleList selected={selected} highlight={highlight} onToggle={interactive ? onToggle : undefined} mode="visible" className="mt-3" />}
    </div>
  );
}
