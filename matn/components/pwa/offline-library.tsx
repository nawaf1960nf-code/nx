"use client";

import { CircleCheck, Download } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, ProgressRing } from "@/components/ui";
import { getStorageInfo, type StorageInfo } from "@/lib/db";
import { loadExerciseLibrary } from "@/lib/exercises";
import { DETAIL_CHUNKS } from "@/lib/exercises/chunks.generated";
import { Num, useT } from "@/lib/i18n/react";
import { CACHE_MEDIA } from "./cache-names";
import { cacheForOffline, serviceWorkerSupported } from "./register-sw";

const DONE_KEY = "matn-offline-library";
const CONCURRENCY = 6;
/** متوسط حجم صورة التمرين (30 ميجا على 1746 ملفًا حسب docs/exercises.md)؛ للتقدير قبل التحميل فقط. */
const AVG_IMAGE_KB = 17.2;
const MB = 1024 * 1024;

interface Progress {
  status: "idle" | "running" | "done" | "partial";
  done: number;
  total: number;
  failed: number;
  bytes: number;
}

const IDLE: Progress = { status: "idle", done: 0, total: 0, failed: 0, bytes: 0 };

function staticBytes(): number {
  return performance
    .getEntriesByType("resource")
    .filter((entry) => entry.name.includes("/_next/static/"))
    .reduce((sum, entry) => sum + ((entry as PerformanceResourceTiming).encodedBodySize || 0), 0);
}

/** صور التمارين التي اجتازت مراجعة الصورة فقط (غير المراجعة لا تُعرض فلا تُحمَّل). */
async function reviewedImages(): Promise<string[]> {
  const library = await loadExerciseLibrary();
  return library.all().flatMap((entry) => (entry.review.image ? entry.media.images.slice(0, 2) : []));
}

/**
 * «حمّل المكتبة للعمل بدون نت»: يجلب شروح كل التمارين (حزم التفاصيل) وصورها المراجعة إلى مخزن
 * الـ Service Worker، ويعرض التقدم والحجم الفعليين. يختفي بهدوء إن لم يكن التخزين مدعومًا.
 */
export function OfflineLibrary() {
  const { t } = useT();
  const [supported, setSupported] = useState<boolean | null>(null);
  const [progress, setProgress] = useState<Progress>(IDLE);
  const [imageCount, setImageCount] = useState<number | null>(null);
  const [storage, setStorage] = useState<StorageInfo | null>(null);
  const cancelled = useRef(false);

  useEffect(() => {
    let alive = true;
    const ok = serviceWorkerSupported() && "caches" in window;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- دعم المتصفح يُعرف بعد التركيب فقط.
    setSupported(ok);
    void getStorageInfo().then((info) => alive && setStorage(info));
    if (!ok) return;
    void reviewedImages().then((images) => alive && setImageCount(images.length));
    try {
      const saved = JSON.parse(window.localStorage.getItem(DONE_KEY) ?? "null") as { total: number; bytes: number } | null;
      if (saved) setProgress({ status: "done", done: saved.total, total: saved.total, failed: 0, bytes: saved.bytes });
    } catch {
      /* لا تخزين */
    }
    return () => {
      alive = false;
      cancelled.current = true;
    };
  }, []);

  const run = async () => {
    cancelled.current = false;
    const images = await reviewedImages();
    const loaders = Object.values(DETAIL_CHUNKS);
    const total = loaders.length + images.length;
    let done = 0;
    let failed = 0;
    let bytes = 0;
    const report = (status: Progress["status"] = "running") => setProgress({ status, done, total, failed, bytes });
    report();

    // شروح التمارين: حزم جافاسكربت يخزّنها الـ Service Worker عند جلبها.
    const before = staticBytes();
    for (const load of loaders) {
      if (cancelled.current) break;
      try {
        await load();
        done++;
      } catch {
        failed++;
      }
      report();
    }
    bytes += Math.max(0, staticBytes() - before);
    cacheForOffline(
      performance
        .getEntriesByType("resource")
        .map((entry) => entry.name)
        .filter((name) => name.startsWith(`${location.origin}/_next/static/`)),
    );

    const cache = await caches.open(CACHE_MEDIA);
    let next = 0;
    const worker = async () => {
      while (!cancelled.current && next < images.length) {
        const url = images[next++];
        try {
          const hit = await cache.match(url);
          const response = hit ?? (await fetch(url));
          if (!response.ok) throw new Error(String(response.status));
          if (!hit) await cache.put(url, response.clone());
          bytes += (await response.blob()).size;
          done++;
        } catch {
          failed++;
        }
        if ((done + failed) % 8 === 0) report();
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));

    const complete = !cancelled.current && failed === 0;
    report(complete ? "done" : "partial");
    if (complete) {
      try {
        window.localStorage.setItem(DONE_KEY, JSON.stringify({ total, bytes }));
      } catch {
        /* لا تخزين */
      }
    }
    void getStorageInfo().then(setStorage);
  };

  if (supported === null) return null;
  const mb = (value: number) => Math.round((value / MB) * 10) / 10;
  const persistedLine =
    storage?.persisted === true ? t("settings.offline.persisted") : storage?.persisted === false ? t("settings.offline.notPersisted") : null;

  return (
    <div className="flex flex-col gap-3" data-testid="offline-library" data-status={supported ? progress.status : "unsupported"}>
      <p className="text-muted">{t("settings.offline.body")}</p>
      {!supported ? (
        <p className="text-sm text-muted">{t("settings.offline.unsupported")}</p>
      ) : progress.status === "running" ? (
        <div className="flex items-center gap-4 rounded-xl bg-sunken p-4">
          <ProgressRing value={progress.total ? (progress.done + progress.failed) / progress.total : 0} label={t("settings.offline.download")} size={4}>
            <span className="font-display text-sm font-bold">
              <Num value={progress.total ? Math.floor(((progress.done + progress.failed) / progress.total) * 100) : 0} />%
            </span>
          </ProgressRing>
          <div className="min-w-0 flex-1">
            <p role="status" className="font-medium" data-testid="offline-progress">
              {t("settings.offline.downloading", { done: progress.done, total: progress.total })}
            </p>
            <p className="text-sm text-muted">{t("settings.offline.size", { mb: mb(progress.bytes) })}</p>
          </div>
          <Button variant="ghost" className="shrink-0 px-3" onClick={() => (cancelled.current = true)}>
            {t("settings.offline.cancel")}
          </Button>
        </div>
      ) : progress.status === "done" ? (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-success-soft p-4 font-medium text-success" data-testid="offline-done">
          <CircleCheck className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          {t("settings.offline.done", { total: progress.total, mb: mb(progress.bytes) })}
        </p>
      ) : (
        <>
          {progress.status === "partial" && (
            <p role="status" className="rounded-xl bg-accent-soft p-4 text-sm">
              {t("settings.offline.partial", { done: progress.done, total: progress.total, failed: progress.total - progress.done })}
            </p>
          )}
          <Button variant="secondary" size="lg" iconStart={<Download />} onClick={() => void run()} data-testid="offline-download" className="self-start">
            {progress.status === "partial" ? t("settings.offline.resume") : t("settings.offline.download")}
          </Button>
          {imageCount !== null && progress.status === "idle" && (
            <p className="text-sm text-muted">{t("settings.offline.estimate", { mb: Math.round((imageCount * AVG_IMAGE_KB) / 1024), count: imageCount })}</p>
          )}
        </>
      )}
      {storage?.usageBytes != null && storage.quotaBytes != null && (
        <p className="text-sm text-muted">{t("settings.offline.storage", { used: mb(storage.usageBytes), quota: Math.round(storage.quotaBytes / MB) })}</p>
      )}
      {persistedLine && <p className="text-sm text-muted">{persistedLine}</p>}
    </div>
  );
}
