"use client";

import { Mic, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Sheet } from "@/components/ui";
import type { Unit } from "@/lib/domain/types";
import { Num, useT } from "@/lib/i18n/react";
import { fromGrams, toGrams } from "@/lib/units";
import { parseSpokenSet, type VoiceParse } from "@/lib/workout/voice-parse";

interface RecognitionResultEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>;
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((event: RecognitionResultEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

/** التسجيل بالصوت يظهر فقط إذا المتصفح يدعم التعرّف على الكلام. */
export function speechSupported(): boolean {
  return recognitionCtor() !== undefined;
}

export interface VoiceResult {
  /** بوحدة العرض. */
  weight: number | null;
  reps: number | null;
  rir: number | null;
}

/** يحوّل الوزن المنطوق لوحدة العرض إن قيلت وحدة أخرى. */
export function toDisplay(parse: VoiceParse, unit: Unit): VoiceResult {
  let weight = parse.weight;
  if (weight !== null && parse.unit && parse.unit !== unit) {
    weight = Math.round(fromGrams(toGrams(weight, parse.unit), unit) * 2) / 2;
  }
  return { weight, reps: parse.reps, rir: parse.rir };
}

/**
 * تسجيل بالصوت: نسمع، نعرض ما فهمناه، والمستخدم يؤكد. لا شيء يُحفظ بلا تأكيد.
 */
export function VoiceSheet({ open, onClose, unit, onConfirm }: { open: boolean; onClose: () => void; unit: Unit; onConfirm: (result: VoiceResult) => void }) {
  const { t, locale } = useT();
  const [state, setState] = useState<"listening" | "result" | "none" | "error">("listening");
  const [heard, setHeard] = useState("");
  const [result, setResult] = useState<VoiceResult | null>(null);
  const recRef = useRef<Recognition | null>(null);

  const listen = useCallback(() => {
    const Ctor = recognitionCtor();
    if (!Ctor) {
      setState("error");
      return;
    }
    recRef.current?.abort();
    const rec = new Ctor();
    rec.lang = locale === "ar" ? "ar-SA" : "en-US";
    rec.interimResults = false;
    rec.maxAlternatives = 3;
    rec.continuous = false;
    let got = false;
    rec.onresult = (event) => {
      const alternatives = Array.from(event.results[0] ?? []).map((a) => a.transcript);
      for (const text of alternatives) {
        const parsed = parseSpokenSet(text);
        if (parsed) {
          got = true;
          setHeard(text);
          setResult(toDisplay(parsed, unit));
          setState("result");
          return;
        }
      }
      got = true;
      setHeard(alternatives[0] ?? "");
      setState("none");
    };
    rec.onerror = () => {
      got = true;
      setState("error");
    };
    rec.onend = () => {
      if (!got) setState("none");
    };
    recRef.current = rec;
    setState("listening");
    setHeard("");
    setResult(null);
    try {
      rec.start();
    } catch {
      setState("error");
    }
  }, [locale, unit]);

  useEffect(() => {
    if (!open) return;
    // البدء من مؤقت: التعرّف يبدأ بعد رسم الورقة.
    const id = window.setTimeout(listen, 0);
    return () => {
      window.clearTimeout(id);
      recRef.current?.abort();
    };
  }, [open, listen]);

  const unitLabel = t(unit === "kg" ? "unit.kg" : "unit.lb");
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("workout.voice.title")}
      description={t("workout.voice.example")}
      footer={
        state === "result" && result ? (
          <div className="flex gap-2">
            <Button variant="secondary" size="lg" iconStart={<RotateCcw />} onClick={listen}>
              {t("workout.voice.again")}
            </Button>
            <Button size="lg" fullWidth onClick={() => { onConfirm(result); onClose(); }} data-testid="voice-confirm">
              {t("workout.voice.use")}
            </Button>
          </div>
        ) : state !== "listening" ? (
          <Button size="lg" fullWidth iconStart={<Mic />} onClick={listen}>
            {t("workout.voice.again")}
          </Button>
        ) : undefined
      }
    >
      <div className="flex min-h-32 flex-col items-center justify-center gap-3 text-center" aria-live="polite">
        {state === "listening" && (
          <>
            <span className="flex size-16 items-center justify-center rounded-full bg-accent-soft text-accent-ink motion-safe:animate-pulse">
              <Mic className="size-8" aria-hidden="true" />
            </span>
            <p className="font-medium">{t("workout.voice.listening")}</p>
          </>
        )}
        {state === "result" && result && (
          <>
            <p className="text-sm text-muted">{t("workout.voice.understood")}</p>
            <p className="font-display text-4xl font-extrabold" data-testid="voice-result">
              {result.weight !== null && (
                <>
                  <Num value={result.weight} /> <span className="font-sans text-lg font-medium text-muted">{unitLabel}</span>
                </>
              )}
              {result.weight !== null && result.reps !== null && <span className="mx-2 text-muted">×</span>}
              {result.reps !== null && <Num value={result.reps} />}
            </p>
            {result.rir !== null && <p className="text-muted">{t("workout.voice.rir", { n: result.rir })}</p>}
            <p className="text-sm text-subtle" dir="auto">
              {t("workout.voice.heard", { text: heard })}
            </p>
          </>
        )}
        {state === "none" && (
          <>
            <p className="font-medium">{t("workout.voice.notUnderstood")}</p>
            {heard && (
              <p className="text-sm text-subtle" dir="auto">
                {t("workout.voice.heard", { text: heard })}
              </p>
            )}
          </>
        )}
        {state === "error" && <p className="font-medium">{t("workout.voice.error")}</p>}
      </div>
    </Sheet>
  );
}
