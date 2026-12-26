"use client";

import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "./fly";

export interface ChalkBurstProps {
  /** مركز الانفجار بإحداثيات الشاشة؛ الافتراضي ثلث الشاشة العلوي. */
  origin?: { x: number; y: number } | null;
  /** pr: طباشير + حلقات قرص زعفرانية. done: غبار طباشير فقط (أخف). */
  kind?: "pr" | "done";
  onDone?: () => void;
}

interface Dust {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  accent: boolean;
}

const DURATION_MS = 1500;

/**
 * احتفال مرة واحدة: غبار طباشير يتطاير من نقطة، ومع الرقم القياسي حلقات قرص بتدريجات تتسع.
 * canvas ثابت فوق الصفحة لا يلتقط اللمس؛ أي لمسة أو مفتاح يوقفه فورًا. مع «تقليل الحركة» لا يُرسم شيء.
 */
export function ChalkBurst({ origin, kind = "pr", onDone }: ChalkBurstProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const finish = () => doneRef.current?.();
    if (!canvas || prefersReducedMotion()) {
      finish();
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      finish();
      return;
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.scale(dpr, dpr);
    const style = getComputedStyle(document.documentElement);
    const chalk = style.getPropertyValue("--chalk").trim() || "#c9d6d3";
    const accent = style.getPropertyValue("--accent-graphic").trim() || "#f4b23e";
    const cx = origin?.x ?? width / 2;
    const cy = origin?.y ?? height * 0.3;

    const count = kind === "pr" ? 120 : 70;
    const dust: Dust[] = Array.from({ length: count }, (_, i) => {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.5 + Math.random() * (kind === "pr" ? 9 : 6);
      return {
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.5,
        r: 0.8 + Math.random() * 2.6,
        life: 0.6 + Math.random() * 0.4,
        accent: kind === "pr" && i % 4 === 0,
      };
    });

    let frame = 0;
    let stopped = false;
    const started = performance.now();
    let last = started;

    const stop = () => {
      if (stopped) return;
      stopped = true;
      window.cancelAnimationFrame(frame);
      ctx.clearRect(0, 0, width, height);
      window.removeEventListener("pointerdown", stop, true);
      window.removeEventListener("keydown", stop, true);
      document.removeEventListener("visibilitychange", stop);
      finish();
    };

    const draw = (now: number) => {
      const t = (now - started) / DURATION_MS;
      if (t >= 1) {
        stop();
        return;
      }
      const dt = Math.min(2.5, (now - last) / 16.67);
      last = now;
      ctx.clearRect(0, 0, width, height);

      if (kind === "pr") {
        // ثلاث حلقات قرص تتسع بفارق زمني، بتدريجات على الحافة.
        for (let ring = 0; ring < 3; ring++) {
          const rt = (t - ring * 0.1) / 0.75;
          if (rt <= 0 || rt >= 1) continue;
          const eased = 1 - Math.pow(1 - rt, 3);
          const radius = 24 + eased * (110 + ring * 46);
          ctx.globalAlpha = (1 - rt) * 0.85;
          ctx.strokeStyle = accent;
          ctx.lineWidth = ring === 0 ? 5 : 2.5;
          ctx.setLineDash(ring === 0 ? [] : [2, (2 * Math.PI * radius) / 60 - 2]);
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }

      for (const p of dust) {
        p.vx *= Math.pow(0.955, dt);
        p.vy = p.vy * Math.pow(0.955, dt) + 0.11 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const alpha = Math.max(0, 1 - t / p.life);
        if (alpha <= 0) continue;
        ctx.globalAlpha = alpha * (p.accent ? 0.95 : 0.7);
        ctx.fillStyle = p.accent ? accent : chalk;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      frame = window.requestAnimationFrame(draw);
    };

    frame = window.requestAnimationFrame(draw);
    window.addEventListener("pointerdown", stop, true);
    window.addEventListener("keydown", stop, true);
    document.addEventListener("visibilitychange", stop);
    return stop;
  }, [origin, kind]);

  return <canvas ref={canvasRef} aria-hidden="true" data-testid="chalk-burst" className="pointer-events-none fixed inset-0 z-50 size-full" />;
}
