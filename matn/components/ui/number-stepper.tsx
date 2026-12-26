"use client";

import { Minus, Plus } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { formatNumber } from "@/lib/i18n";
import { useT } from "@/lib/i18n/react";
import { cn } from "./cn";
import { haptic } from "./motion/haptic";
import { RollingDigits } from "./motion/rolling-digits";

const HOLD_DELAY_MS = 420;
/** الضغط المطوّل يتسارع: يبدأ كل 90ms وينزل تدريجيًا إلى 36ms. */
const HOLD_INTERVAL_MS = 90;
const HOLD_MIN_INTERVAL_MS = 36;
const HOLD_ACCELERATION = 0.9;

/** يقبل الأرقام الهندية والفاصلة العربية من لوحات المفاتيح العربية. */
export function parseNumericInput(text: string): number | null {
  const normalized = text
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u066B\u060C,]/g, ".")
    .replace(/[^\d.\-]/g, "");
  if (normalized === "" || normalized === "-" || normalized === ".") return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

/**
 * ما يُكتب يُنظَّف فورًا (أرقام وفاصلة عشرية واحدة)، حتى يرى المستخدم ما سيُحفظ بالضبط
 * بدل أن يرجع الحقل بصمت للقيمة القديمة عند نص غير صالح.
 */
function sanitizeDraft(text: string): string {
  let seenSeparator = false;
  let out = "";
  for (const ch of text) {
    if (/[\d\u0660-\u0669\u06F0-\u06F9]/.test(ch)) out += ch;
    else if (/[.,\u066B\u060C]/.test(ch) && !seenSeparator) {
      seenSeparator = true;
      out += ch;
    }
  }
  return out;
}

function decimalsOf(step: number): number {
  const text = String(step);
  const dot = text.indexOf(".");
  return dot === -1 ? 0 : text.length - dot - 1;
}

export interface NumberStepperProps {
  label: string;
  /** يخفي العنوان بصريًا (يبقى لقارئ الشاشة). */
  hideLabel?: boolean;
  value: number;
  onChange: (value: number) => void;
  step?: number;
  min?: number;
  max?: number;
  /** الوحدة تحت الرقم (كجم، تكرار). */
  unit?: ReactNode;
  /** lg للنماذج العادية، xl لشاشة التمرين. */
  size?: "lg" | "xl";
  disabled?: boolean;
  className?: string;
}

/**
 * عدّاد بأزرار كبيرة للوزن والتكرارات. الترتيب ثابت (ناقص يسار، زائد يمين)
 * في العربية والإنجليزية لأنه خط أعداد، وحتى لا تتغير عادة اليد بتغيير اللغة.
 */
export function NumberStepper({
  label,
  hideLabel,
  value,
  onChange,
  step = 1,
  min = 0,
  max = 9999,
  unit,
  size = "lg",
  disabled = false,
  className,
}: NumberStepperProps) {
  const { t } = useT();
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const decimals = decimalsOf(step);

  // أحدث قيمة للضغط المطوّل (المؤقت يعيش أطول من الرسم).
  const latest = useRef({ value, onChange });
  useEffect(() => {
    latest.current = { value, onChange };
  });

  const clamp = (next: number) => Math.min(max, Math.max(min, Number(next.toFixed(Math.max(decimals, 2)))));
  const nudge = (direction: 1 | -1) => {
    const current = latest.current.value;
    const next = clamp(current + direction * step);
    if (next !== current) {
      latest.current.value = next;
      latest.current.onChange(next);
      haptic("tick");
    }
  };

  const timers = useRef<{ delay?: number }>({});
  const stopHold = () => {
    window.clearTimeout(timers.current.delay);
    timers.current = {};
  };
  useEffect(() => stopHold, []);

  const startHold = (event: PointerEvent<HTMLButtonElement>, direction: 1 | -1) => {
    if (event.button !== 0) return;
    // رقم مكتوب ولم يُثبَّت بعد: نعتمده أولًا ثم نزيد عليه، لا نرميه.
    if (draft !== null) {
      const parsed = parseNumericInput(draft);
      if (parsed !== null) {
        const typed = clamp(parsed);
        latest.current.value = typed;
        latest.current.onChange(typed);
      }
      setDraft(null);
    }
    nudge(direction);
    stopHold();
    let interval = HOLD_INTERVAL_MS;
    const repeat = () => {
      nudge(direction);
      interval = Math.max(HOLD_MIN_INTERVAL_MS, interval * HOLD_ACCELERATION);
      timers.current.delay = window.setTimeout(repeat, interval);
    };
    timers.current.delay = window.setTimeout(repeat, HOLD_DELAY_MS);
  };
  // detail=0 يعني تفعيل من لوحة المفاتيح؛ ضغط المؤشر عولج في onPointerDown.
  const keyboardNudge = (event: MouseEvent<HTMLButtonElement>, direction: 1 | -1) => {
    if (event.detail === 0) nudge(direction);
  };

  const commitDraft = () => {
    if (draft === null) return;
    const parsed = parseNumericInput(draft);
    if (parsed !== null) onChange(clamp(parsed));
    setDraft(null);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      commitDraft();
      nudge(event.key === "ArrowUp" ? 1 : -1);
    } else if (event.key === "Enter") {
      commitDraft();
    }
  };

  const xl = size === "xl";
  const stepButton = cn(
    // دائرة كاملة: من عائلة القرص. الحد القوي يبقى لأنه عنصر تحكم بلا نص.
    "inline-flex shrink-0 select-none items-center justify-center rounded-full border border-border-strong bg-raised text-fg shadow-plate press",
    "hover:bg-sunken active:scale-90 active:bg-border disabled:pointer-events-none disabled:border-transparent disabled:bg-sunken disabled:text-subtle disabled:shadow-none",
    xl ? "size-[min(var(--spacing-touch-xl),24vw)] [&>svg]:size-8" : "size-[min(var(--spacing-touch-lg),22vw)] [&>svg]:size-6",
  );

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className={cn("text-sm font-medium text-muted", hideLabel && "sr-only")}>
        {label}
      </label>
      <div dir="ltr" className="flex items-center gap-1.5">
        <button
          type="button"
          className={stepButton}
          aria-label={t("stepper.decrease", { label })}
          disabled={disabled || value <= min}
          onPointerDown={(event) => startHold(event, -1)}
          onPointerUp={stopHold}
          onPointerLeave={stopHold}
          onPointerCancel={stopHold}
          onClick={(event) => keyboardNudge(event, -1)}
          onContextMenu={(event) => event.preventDefault()}
        >
          <Minus aria-hidden="true" />
        </button>
        <div
          className={cn(
            "knurl relative flex min-w-0 flex-1 flex-col items-center justify-center rounded-lg bg-sunken transition-ui",
            "has-[input:focus-visible]:outline-[0.1875rem] has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-ring has-[input:focus-visible]:outline-solid",
            xl ? "min-h-touch-xl rounded-xl py-1" : "min-h-touch-lg",
          )}
        >
          <span className="relative block w-full">
          <input
            id={id}
            role="spinbutton"
            inputMode={decimals > 0 ? "decimal" : "numeric"}
            autoComplete="off"
            enterKeyHint="done"
            disabled={disabled}
            aria-valuenow={value}
            aria-valuemin={min}
            aria-valuemax={max}
            value={draft ?? formatNumber(value, { maxFraction: Math.max(decimals, 2) })}
            onChange={(event) => setDraft(sanitizeDraft(event.target.value))}
            onFocus={(event) => {
              setFocused(true);
              event.target.select();
            }}
            onBlur={() => {
              setFocused(false);
              commitDraft();
            }}
            onKeyDown={onKeyDown}
            className={cn(
              "block w-full bg-transparent text-center font-display font-black tabular-nums outline-none disabled:text-subtle",
              // خارج الكتابة يظهر الرقم من طبقة الخانات المتدحرجة فوق الحقل؛ عند التركيز يرجع نص الحقل نفسه.
              focused || draft !== null ? "text-fg" : "text-transparent caret-transparent",
              xl ? "text-numeral" : "text-2xl",
            )}
          />
          {!focused && draft === null && (
            <span className={cn("pointer-events-none absolute inset-0 flex items-center justify-center font-display font-black", disabled ? "text-subtle" : "text-fg", xl ? "text-numeral" : "text-2xl")}>
              <RollingDigits text={formatNumber(value, { maxFraction: Math.max(decimals, 2) })} />
            </span>
          )}
          </span>
          {unit && (
            <span dir="auto" className={cn("pointer-events-none text-muted", xl ? "-mt-1 text-sm" : "-mt-1 text-xs")}>
              {unit}
            </span>
          )}
        </div>
        <button
          type="button"
          className={stepButton}
          aria-label={t("stepper.increase", { label })}
          disabled={disabled || value >= max}
          onPointerDown={(event) => startHold(event, 1)}
          onPointerUp={stopHold}
          onPointerLeave={stopHold}
          onPointerCancel={stopHold}
          onClick={(event) => keyboardNudge(event, 1)}
          onContextMenu={(event) => event.preventDefault()}
        >
          <Plus aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
