"use client";

import { useT } from "@/lib/i18n/react";

/*
 * رسومات دليل التثبيت: SVG مرسومة يدويًا بألوان رموز التصميم (تتبع المظهر)، والنص داخلها من القاموس.
 * الرسم يقلّد شكل واجهة النظام بدون نسخ أيقوناته حرفيًا. العنصر المطلوب ضغطه وحده بالزعفراني.
 */

const frame = "h-auto w-full rounded-lg bg-sunken";

function useTextSide(width: number, pad: number) {
  const { dir } = useT();
  return dir === "rtl" ? ({ x: width - pad, direction: "rtl" } as const) : ({ x: pad, direction: "ltr" } as const);
}

function ShareGlyph({ x, y, className }: { x: number; y: number; className?: string }) {
  return (
    <g transform={`translate(${x} ${y})`} fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M-7 -3h-3v15h20v-15h-3" />
      <path d="M0 4v-18" />
      <path d="M-5 -9l5-5 5 5" />
    </g>
  );
}

function PlusSquare({ x, y, className }: { x: number; y: number; className?: string }) {
  return (
    <g transform={`translate(${x} ${y})`} fill="none" strokeWidth="2.2" strokeLinecap="round" className={className}>
      <rect x="-10" y="-10" width="20" height="20" rx="5" />
      <path d="M0 -5v10M-5 0h10" />
    </g>
  );
}

/** 1: شريط سفاري السفلي وزر المشاركة. */
export function IosShareArt() {
  const { t } = useT();
  return (
    <svg viewBox="0 0 320 120" role="img" aria-label={t("install.art.share")} className={frame}>
      <rect x="20" y="14" width="280" height="34" rx="12" className="fill-surface stroke-border" strokeWidth="1.5" />
      <rect x="120" y="27" width="80" height="8" rx="4" className="fill-border" />
      <rect x="0" y="62" width="320" height="58" className="fill-surface" />
      <path d="M0 62h320" className="stroke-border" strokeWidth="1.5" />
      <g fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="stroke-subtle">
        <path d="M44 82l-8 9 8 9" />
        <path d="M96 82l8 9-8 9" />
        <path d="M212 81h10a6 6 0 0 1 6 6v14a6 6 0 0 0-6-5h-10zM244 81h-10a6 6 0 0 0-6 6" />
        <rect x="270" y="84" width="14" height="14" rx="3" />
        <path d="M275 80h10a3 3 0 0 1 3 3v10" />
      </g>
      <circle cx="160" cy="91" r="23" className="fill-accent-soft stroke-accent-graphic" strokeWidth="2.5" />
      <ShareGlyph x={160} y={92} className="stroke-accent-ink" />
    </svg>
  );
}

/** 2: قائمة المشاركة وخيار «إضافة إلى الشاشة الرئيسية». */
export function IosMenuArt() {
  const { t, dir } = useT();
  const text = useTextSide(320, 36);
  const iconX = dir === "rtl" ? 46 : 274;
  const row = (y: number, label: string, active = false) => (
    <g key={y}>
      {active && <rect x="20" y={y - 21} width="280" height="42" rx="10" className="fill-accent-soft stroke-accent-graphic" strokeWidth="2.5" />}
      <text x={text.x} y={y + 5} direction={text.direction} fontSize="15" fontWeight={active ? 700 : 500} className={active ? "fill-accent-ink" : "fill-muted"}>
        {label}
      </text>
    </g>
  );
  return (
    <svg viewBox="0 0 320 176" role="img" aria-label={t("install.art.menu")} className={frame}>
      <rect x="10" y="10" width="300" height="180" rx="16" className="fill-surface" />
      <rect x="140" y="18" width="40" height="5" rx="2.5" className="fill-border" />
      {row(52, t("install.ios.copy"))}
      <path d="M26 76h268" className="stroke-border" strokeWidth="1" />
      {row(100, t("install.ios.menuItem"), true)}
      <PlusSquare x={iconX} y={100} className="stroke-accent-ink" />
      <path d="M26 126h268" className="stroke-border" strokeWidth="1" />
      {row(150, t("install.ios.bookmark"))}
    </svg>
  );
}

/** 3: نافذة الإضافة وزر «إضافة». */
export function IosAddArt() {
  const { t, dir } = useT();
  const addX = dir === "rtl" ? 50 : 270;
  const cancelX = dir === "rtl" ? 270 : 50;
  return (
    <svg viewBox="0 0 320 150" role="img" aria-label={t("install.art.add")} className={frame}>
      <rect x="10" y="10" width="300" height="160" rx="16" className="fill-surface" />
      <text x={cancelX} y="42" textAnchor="middle" fontSize="15" className="fill-subtle">
        {t("install.ios.cancel")}
      </text>
      <rect x={addX - 36} y="20" width="72" height="34" rx="10" className="fill-accent-soft stroke-accent-graphic" strokeWidth="2.5" />
      <text x={addX} y="42" textAnchor="middle" fontSize="15" fontWeight="700" className="fill-accent-ink">
        {t("install.ios.add")}
      </text>
      <path d="M26 66h268" className="stroke-border" strokeWidth="1" />
      <g transform={`translate(${dir === "rtl" ? 238 : 30} 82)`}>
        <rect width="52" height="52" rx="13" className="fill-accent" />
        <g className="stroke-on-accent" fill="none" strokeWidth="6.5" strokeLinecap="round" transform="scale(1.083)">
          <circle cx="30.5" cy="25.5" r="7.5" />
          <path d="M10 33h20.5" />
          <path d="M15 17.5l8.5-4" strokeWidth="4.5" />
        </g>
      </g>
      <text x={dir === "rtl" ? 224 : 96} y="104" direction={dir} fontSize="17" fontWeight="700" className="fill-fg">
        {t("app.name")}
      </text>
      <rect x={dir === "rtl" ? 104 : 96} y="116" width="120" height="7" rx="3.5" className="fill-border" />
    </svg>
  );
}

/** أندرويد 1: قائمة النقاط الثلاث وخيار التثبيت. */
export function AndroidMenuArt() {
  const { t, dir } = useT();
  const text = useTextSide(320, 150);
  const dotsX = dir === "rtl" ? 30 : 290;
  const panelX = dir === "rtl" ? 14 : 136;
  const textX = dir === "rtl" ? panelX + 154 : panelX + 16;
  return (
    <svg viewBox="0 0 320 170" role="img" aria-label={t("install.art.androidMenu")} className={frame}>
      <rect x="0" y="0" width="320" height="46" className="fill-surface" />
      <rect x={dir === "rtl" ? 60 : 20} y="11" width="240" height="24" rx="12" className="fill-sunken" />
      <circle cx={dotsX} cy="23" r="17" className="fill-accent-soft stroke-accent-graphic" strokeWidth="2.5" />
      <g className="fill-accent-ink">
        <circle cx={dotsX} cy="15" r="2.6" />
        <circle cx={dotsX} cy="23" r="2.6" />
        <circle cx={dotsX} cy="31" r="2.6" />
      </g>
      <rect x={panelX} y="52" width="170" height="110" rx="10" className="fill-surface stroke-border" strokeWidth="1.5" />
      <rect x={panelX + 16} y="68" width="96" height="7" rx="3.5" className="fill-border" />
      <rect x={panelX + 6} y="88" width="158" height="36" rx="8" className="fill-accent-soft stroke-accent-graphic" strokeWidth="2.5" />
      <text x={textX} y="111" direction={text.direction} fontSize="14" fontWeight="700" className="fill-accent-ink">
        {t("install.android.menuItem")}
      </text>
      <rect x={panelX + 16} y="138" width="120" height="7" rx="3.5" className="fill-border" />
    </svg>
  );
}

/** أندرويد/كمبيوتر: نافذة تأكيد التثبيت. */
export function InstallConfirmArt() {
  const { t, dir } = useT();
  const btnX = dir === "rtl" ? 40 : 200;
  return (
    <svg viewBox="0 0 320 130" role="img" aria-label={t("install.art.androidConfirm")} className={frame}>
      <rect x="20" y="14" width="280" height="102" rx="14" className="fill-surface stroke-border" strokeWidth="1.5" />
      <g transform={`translate(${dir === "rtl" ? 248 : 36} 28)`}>
        <rect width="36" height="36" rx="9" className="fill-accent" />
        <g className="stroke-on-accent" fill="none" strokeWidth="6.5" strokeLinecap="round" transform="scale(0.75)">
          <circle cx="30.5" cy="25.5" r="7.5" />
          <path d="M10 33h20.5" />
        </g>
      </g>
      <text x={dir === "rtl" ? 236 : 84} y="52" direction={dir} fontSize="16" fontWeight="700" className="fill-fg">
        {t("app.name")}
      </text>
      <rect x={btnX} y="76" width="80" height="30" rx="15" className="fill-accent-soft stroke-accent-graphic" strokeWidth="2.5" />
      <text x={btnX + 40} y="96" textAnchor="middle" fontSize="14" fontWeight="700" className="fill-accent-ink">
        {t("install.android.confirm")}
      </text>
      <text x={dir === "rtl" ? 240 : 80} y="96" textAnchor="middle" fontSize="14" className="fill-subtle">
        {t("install.ios.cancel")}
      </text>
    </svg>
  );
}

/** كمبيوتر: شريط العنوان وأيقونة التثبيت. */
export function DesktopBarArt() {
  const { t } = useT();
  return (
    <svg viewBox="0 0 320 84" role="img" aria-label={t("install.art.desktop")} className={frame}>
      <rect x="0" y="0" width="320" height="84" className="fill-surface" />
      <g className="fill-border">
        <circle cx="20" cy="20" r="5" />
        <circle cx="38" cy="20" r="5" />
        <circle cx="56" cy="20" r="5" />
      </g>
      <rect x="16" y="40" width="288" height="32" rx="16" className="fill-sunken" />
      <rect x="34" y="52" width="110" height="8" rx="4" className="fill-border" />
      <circle cx="278" cy="56" r="19" className="fill-accent-soft stroke-accent-graphic" strokeWidth="2.5" />
      <g fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="stroke-accent-ink">
        <rect x="268" y="47" width="20" height="14" rx="2.5" />
        <path d="M278 50v7M274.5 54l3.5 3.5 3.5-3.5M272 66h12" />
      </g>
    </svg>
  );
}
