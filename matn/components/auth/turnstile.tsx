"use client";

import { useEffect, useRef, useState } from "react";
import { publicEnv } from "@/lib/env/public";
import { useT } from "@/lib/i18n/react";

/**
 * مربع فحص «أنك إنسان» (Cloudflare Turnstile). الرمز الناتج يتحقق منه السيرفر؛ المتصفح لا يقرر شيئًا.
 * بلا مفتاح الموقع العام (تشغيل محلي فقط؛ الإنتاج يرفض الإقلاع بدونه) لا يُرسم شيء.
 */

const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

interface TurnstileApi {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  remove: (id: string) => void;
  reset: (id?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let loading: Promise<TurnstileApi> | null = null;

function loadScript(): Promise<TurnstileApi> {
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    if (window.turnstile) return resolve(window.turnstile);
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile missing")));
    script.onerror = () => reject(new Error("turnstile blocked"));
    document.head.appendChild(script);
  }).catch((err) => {
    loading = null; // محاولة جديدة عند إعادة الرسم
    throw err;
  });
  return loading;
}

export const turnstileEnabled = publicEnv.turnstileSiteKey !== null;

export function Turnstile({ onToken, resetKey = 0 }: { onToken: (token: string | null) => void; resetKey?: number }) {
  const { t, locale } = useT();
  const host = useRef<HTMLDivElement>(null);
  const callback = useRef(onToken);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    callback.current = onToken;
  }, [onToken]);

  useEffect(() => {
    const siteKey = publicEnv.turnstileSiteKey;
    const el = host.current;
    if (!siteKey || !el) return;
    let widget: string | null = null;
    let cancelled = false;
    callback.current(null);
    loadScript()
      .then((api) => {
        if (cancelled) return;
        widget = api.render(el, {
          sitekey: siteKey,
          language: locale,
          theme: "auto",
          callback: (token: string) => callback.current(token),
          "expired-callback": () => callback.current(null),
          "error-callback": () => callback.current(null),
        });
        setState("ready");
      })
      .catch(() => {
        if (!cancelled) setState("failed");
      });
    return () => {
      cancelled = true;
      if (widget && window.turnstile) window.turnstile.remove(widget);
    };
  }, [locale, resetKey]);

  if (!turnstileEnabled) return null;
  return (
    <div data-testid="turnstile">
      <div ref={host} aria-label={t("auth.captcha.label")} className="min-h-[4.0625rem]" />
      {state === "loading" && <p className="text-sm text-muted">{t("auth.captcha.loading")}</p>}
      {state === "failed" && (
        <p role="alert" className="text-sm font-medium text-danger">
          {t("auth.captcha.unavailable")}
        </p>
      )}
    </div>
  );
}
