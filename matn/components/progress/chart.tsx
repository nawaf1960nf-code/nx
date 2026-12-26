"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { cn } from "@/components/ui";
import { useDrawOnce } from "@/components/ui/motion";
import type { ISODate } from "@/lib/domain/types";
import { diffDays } from "@/lib/engine";

export interface ChartPoint {
  date: ISODate;
  value: number;
}

export interface LineChartProps {
  /** عنوان ووصف لقارئ الشاشة (title/desc داخل الرسم). */
  title: string;
  description: string;
  /** السلسلة الأساسية: خط زعفراني بنقاط. */
  line: readonly ChartPoint[];
  lineLabel: string;
  /** سلسلة ثانوية اختيارية: نقاط محايدة بلا خط (القياسات الخام). */
  dots?: readonly ChartPoint[];
  dotsLabel?: string;
  formatValue: (value: number) => string;
  formatDate: (date: ISODate) => string;
  /** عنوانا عمودي الجدول البديل. */
  dateHeader: string;
  testId?: string;
  className?: string;
}

/** حدود «لطيفة» لمحور القيم: 3 خطوط شبكة بأرقام مدوّرة. */
export function niceScale(min: number, max: number): { lo: number; hi: number; ticks: number[] } {
  if (!(max > min)) {
    const pad = Math.abs(max) * 0.05 || 1;
    min -= pad;
    max += pad;
  }
  const raw = (max - min) / 2;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? raw;
  const lo = Math.floor(min / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v < max + step - 1e-9; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return { lo, hi: ticks[ticks.length - 1], ticks };
}

/**
 * منحنى زمني مكتوب يدويًا (SVG). الرسم بمقاس حاويته الفعلي فتبقى النصوص بمقاس rem،
 * والزمن يتبع اتجاه القراءة (الأقدم في بداية السطر). الخط يُرسم مرة واحدة عند أول ظهور (ولا شيء مع «تقليل الحركة»).
 * لقارئ الشاشة: عنوان ووصف + جدول مخفي بصريًا بكل القيم.
 */
export function LineChart({ title, description, line, lineLabel, dots, dotsLabel, formatValue, formatDate, dateHeader, testId, className }: LineChartProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ width: number; rem: number } | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const titleId = useId();
  const descId = useId();
  const drawn = useDrawOnce(ref);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => setBox({ width: node.clientWidth, rem: parseFloat(getComputedStyle(document.documentElement).fontSize) || 16 });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const all = useMemo(() => [...line, ...(dots ?? [])], [line, dots]);
  const selected = picked !== null && picked < line.length ? picked : line.length - 1;
  const current = line[selected];

  let plot = null;
  if (box && box.width > 0 && all.length > 0) {
    const k = box.rem / 16;
    const scale = niceScale(Math.min(...all.map((p) => p.value)), Math.max(...all.map((p) => p.value)));
    const labels = scale.ticks.map(formatValue);
    const gutter = Math.max(...labels.map((l) => l.length)) * 8.5 * k + 10 * k;
    const height = 184 * k;
    const top = 12 * k;
    const bottom = 30 * k;
    const edge = 14 * k;
    const first = all.reduce((a, p) => (p.date < a ? p.date : a), all[0].date);
    const last = all.reduce((a, p) => (p.date > a ? p.date : a), all[0].date);
    const span = Math.max(1, diffDays(first, last));
    // الزمن يمشي من اليسار لليمين في كل اللغات (خط أعداد)، حتى يظهر التحسن صعودًا لا نزولًا.
    const rtl: boolean = false;
    // المحور الرأسي في بداية السطر، والزمن يمشي مع القراءة.
    const x0 = rtl ? edge : gutter;
    const x1 = rtl ? box.width - gutter : box.width - edge;
    const fx = (date: ISODate) => {
      const f = last === first ? 0.5 : diffDays(first, date) / span;
      return rtl ? x1 - f * (x1 - x0) : x0 + f * (x1 - x0);
    };
    const fy = (value: number) => top + (1 - (value - scale.lo) / (scale.hi - scale.lo)) * (height - top - bottom);
    const path = line.map((p, i) => `${i === 0 ? "M" : "L"}${fx(p.date).toFixed(1)} ${fy(p.value).toFixed(1)}`).join(" ");
    const labelX = rtl ? box.width - 2 : 2;
    plot = (
      <svg width={box.width} height={height} viewBox={`0 0 ${box.width} ${height}`} role="img" aria-labelledby={`${titleId} ${descId}`} className="block">
        <title id={titleId}>{title}</title>
        <desc id={descId}>{description}</desc>
        {scale.ticks.map((tick, i) => (
          <g key={tick}>
            <line x1={x0 - (rtl ? edge : 0)} x2={x1 + (rtl ? 0 : edge)} y1={fy(tick)} y2={fy(tick)} className="stroke-border" strokeWidth={1} />
            <text x={labelX} y={fy(tick)} dy="0.32em" textAnchor={rtl ? "end" : "start"} direction="ltr" className="fill-muted text-xs tabular-nums">
              {labels[i]}
            </text>
          </g>
        ))}
        <text x={fx(first)} y={height - 8 * k} textAnchor="start" className="fill-muted text-xs">
          {formatDate(first)}
        </text>
        {last !== first && (
          <text x={fx(last)} y={height - 8 * k} textAnchor="end" className="fill-muted text-xs">
            {formatDate(last)}
          </text>
        )}
        {dots?.map((p, i) => (
          <circle key={`d${i}`} cx={fx(p.date)} cy={fy(p.value)} r={3.5 * k} className="chart-dot fill-subtle" />
        ))}
        {line.length > 1 && <path d={path} pathLength={1} fill="none" className="chart-line stroke-accent-graphic" strokeWidth={2.5 * k} strokeLinejoin="round" strokeLinecap="round" />}
        {current && <line x1={fx(current.date)} x2={fx(current.date)} y1={top} y2={height - bottom} className="stroke-border-strong" strokeWidth={1} strokeDasharray={`${3 * k} ${3 * k}`} />}
        {line.map((p, i) => (
          <circle key={`l${i}`} cx={fx(p.date)} cy={fy(p.value)} r={(i === selected ? 6 : 4.5) * k} className="chart-dot fill-accent-graphic stroke-surface" strokeWidth={2 * k} />
        ))}
        {line.map((p, i) => (
          // هدف لمس أكبر من العلامة؛ القيمة تظهر في السطر تحت الرسم.
          <circle key={`h${i}`} cx={fx(p.date)} cy={fy(p.value)} r={Math.max(12 * k, Math.min(24 * k, (x1 - x0) / Math.max(1, line.length) / 2))} fill="transparent" data-point={i} onPointerEnter={() => setPicked(i)} onClick={() => setPicked(i)} />
        ))}
      </svg>
    );
  }

  return (
    <figure className={cn("min-w-0", className)} data-testid={testId} data-chart="" data-drawn={drawn}>
      <div ref={ref} className="min-h-[11.5rem] w-full">
        {plot}
      </div>
      <figcaption className="mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm text-muted">
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block h-0.5 w-5 rounded-full bg-accent-graphic" />
            {lineLabel}
          </span>
          {dots && dotsLabel && (
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="inline-block size-2 rounded-full bg-subtle" />
              {dotsLabel}
            </span>
          )}
        </span>
        {current && (
          <span aria-live="polite" data-testid={testId ? `${testId}-readout` : undefined}>
            {formatDate(current.date)}:{" "}
            <bdi dir="ltr" data-num="" translate="no" className="font-display font-bold text-fg">
              {formatValue(current.value)}
            </bdi>
          </span>
        )}
      </figcaption>
      {/* الجدول داخل حاوية مخفية بصريًا: sr-only على الجدول نفسه لا يقيّد عرضه فيوسّع الصفحة. */}
      <div className="sr-only">
      <table data-testid={testId ? `${testId}-table` : undefined}>
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">{dateHeader}</th>
            <th scope="col">{lineLabel}</th>
          </tr>
        </thead>
        <tbody>
          {line.map((p, i) => (
            <tr key={i}>
              <th scope="row">{formatDate(p.date)}</th>
              <td data-value={p.value}>{formatValue(p.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </figure>
  );
}
