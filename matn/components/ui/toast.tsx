"use client";

import { CircleAlert, CircleCheck, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useT } from "@/lib/i18n/react";
import { cn } from "./cn";

export type ToastTone = "success" | "danger" | "neutral";

export interface ToastOptions {
  message: string;
  tone?: ToastTone;
  /** فعل واحد اختياري (تراجع، إعادة المحاولة). */
  action?: { label: string; onClick: () => void };
  /** بالمللي ثانية. الأخطاء تبقى أطول افتراضيًا. */
  duration?: number;
}

interface ToastItem extends Required<Pick<ToastOptions, "message" | "tone">> {
  id: number;
  /** يخرج بحركة قصيرة ثم يُزال. */
  leaving?: boolean;
  action?: ToastOptions["action"];
}

interface ToastContextValue {
  show: (options: ToastOptions) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);
const MAX_VISIBLE = 3;
const EXIT_MS = 140;

export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useT();
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, number>());

  const dismiss = useCallback((id: number) => {
    window.clearTimeout(timers.current.get(id));
    // خروج أسرع من الدخول ثم إزالة؛ المؤقت نفسه يُلغى عند إزالة المزوّد.
    setItems((current) => current.map((item) => (item.id === id ? { ...item, leaving: true } : item)));
    timers.current.set(
      id,
      window.setTimeout(() => {
        timers.current.delete(id);
        setItems((current) => current.filter((item) => item.id !== id));
      }, EXIT_MS),
    );
  }, []);

  const show = useCallback(
    ({ message, tone = "neutral", action, duration }: ToastOptions) => {
      const id = nextId.current++;
      setItems((current) => [...current.slice(-(MAX_VISIBLE - 1)), { id, message, tone, action }]);
      const timeout = duration ?? (tone === "danger" ? 9000 : action ? 7000 : 4000);
      timers.current.set(
        id,
        window.setTimeout(() => dismiss(id), timeout),
      );
    },
    [dismiss],
  );

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((timer) => window.clearTimeout(timer));
  }, []);

  const value = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* المنطقة موجودة دائمًا حتى يعلن قارئ الشاشة ما يُضاف إليها. فوق الشريط السفلي على الجوال. */}
      <div
        role="region"
        aria-label={t("a11y.notifications")}
        className="pointer-events-none fixed inset-x-0 bottom-nav z-50 flex flex-col items-center gap-2 px-4 pb-3 lg:bottom-0 lg:items-end lg:pb-6 lg:pe-6"
      >
        {items.map((item) => (
          <div
            key={item.id}
            role={item.tone === "danger" ? "alert" : "status"}
            className={cn(
              "pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-xl border bg-raised py-1.5 ps-4 pe-1.5 text-fg shadow-e3",
              "transition-[opacity,transform] duration-(--dur-exit-base) ease-exit",
              item.leaving ? "translate-y-2 scale-[0.97] opacity-0" : "animate-toast-in",
              item.tone === "danger" ? "border-danger" : "border-hairline",
            )}
          >
            {item.tone === "success" && <CircleCheck className="size-6 shrink-0 animate-stamp text-success" aria-hidden="true" />}
            {item.tone === "danger" && <CircleAlert className="size-6 shrink-0 text-danger" aria-hidden="true" />}
            <p className="min-w-0 flex-1 py-2 text-sm font-medium">{item.message}</p>
            {item.action && (
              <button
                type="button"
                onClick={() => {
                  item.action?.onClick();
                  dismiss(item.id);
                }}
                className="min-h-touch shrink-0 rounded-md px-3 font-display text-sm font-bold text-accent-ink transition-ui hover:bg-sunken"
              >
                {item.action.label}
              </button>
            )}
            <button
              type="button"
              aria-label={t("action.dismiss")}
              onClick={() => dismiss(item.id)}
              className="inline-flex size-touch shrink-0 items-center justify-center rounded-md text-muted transition-ui hover:bg-sunken hover:text-fg"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside <ToastProvider>");
  return context;
}
