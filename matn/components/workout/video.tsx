"use client";

import { Circle, Square, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, SegmentedControl, Sheet } from "@/components/ui";
import { newId } from "@/lib/db";
import { useT } from "@/lib/i18n/react";
import { useNow } from "@/lib/workout/hooks";
import { deleteClip, listClips, saveClip, type StoredClip } from "@/lib/workout/store";
import { Clock } from "./shared";

/** تصوير الأداء يظهر فقط إذا المتصفح يدعم الكاميرا والتسجيل. */
export function videoSupported(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function" && typeof window !== "undefined" && typeof window.MediaRecorder === "function";
}

const RATES = [0.25, 0.5, 1] as const;

function ClipPlayer({ clip, onDelete }: { clip: StoredClip; onDelete: () => void }) {
  const { t } = useT();
  const ref = useRef<HTMLVideoElement | null>(null);
  const [rate, setRate] = useState<number>(0.5);
  // الرابط المؤقت يعيش مع عنصر الفيديو ويُلغى معه.
  const attach = useCallback(
    (node: HTMLVideoElement | null) => {
      ref.current = node;
      if (!node) return;
      const url = URL.createObjectURL(clip.blob);
      node.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [clip.blob],
  );
  useEffect(() => {
    if (ref.current) ref.current.playbackRate = rate;
  }, [rate]);
  return (
    <li className="flex flex-col gap-2" data-testid="clip">
      <video ref={attach} controls playsInline muted className="aspect-[3/4] max-h-[50dvh] w-full rounded-xl bg-sunken object-contain" onLoadedMetadata={(e) => (e.currentTarget.playbackRate = rate)} />
      <div className="flex items-end justify-between gap-2">
        <SegmentedControl label={t("workout.video.speed")} options={RATES.map((r) => ({ value: r, label: `${r}×` }))} value={rate} onChange={setRate} />
        <Button variant="ghost" size="md" iconStart={<Trash2 />} onClick={onDelete} data-testid="clip-delete">
          {t("action.delete")}
        </Button>
      </div>
    </li>
  );
}

/**
 * تصوير مجموعة ومراجعتها بالحركة البطيئة. المقطع يبقى على هذا الجهاز فقط
 * (IndexedDB)، لا يُرفع، ويُمسح عند إنهاء التمرين أو بزر الحذف.
 */
export function VideoSheet({ open, onClose, sessionId, itemId }: { open: boolean; onClose: () => void; sessionId: string; itemId: string }) {
  const { t } = useT();
  const preview = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const [state, setState] = useState<"idle" | "ready" | "recording" | "denied">("idle");
  const [startedAt, setStartedAt] = useState(0);
  const [clips, setClips] = useState<StoredClip[]>([]);
  const now = useNow(state === "recording", 500);

  const refresh = useCallback(async () => {
    const all = await listClips(sessionId).catch(() => []);
    setClips(all.filter((c) => c.itemId === itemId));
  }, [sessionId, itemId]);

  const stopStream = useCallback(() => {
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    listClips(sessionId)
      .catch(() => [])
      .then((all) => !cancelled && setClips(all.filter((c) => c.itemId === itemId)));
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" }, audio: false })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((track) => track.stop());
          return;
        }
        stream.current = s;
        if (preview.current) preview.current.srcObject = s;
        setState("ready");
      })
      .catch(() => !cancelled && setState("denied"));
    return () => {
      cancelled = true;
      if (recorder.current && recorder.current.state !== "inactive") recorder.current.stop();
      stopStream();
      setState("idle");
    };
  }, [open, sessionId, itemId, stopStream]);

  const record = () => {
    if (!stream.current) return;
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(stream.current);
    rec.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    rec.onstop = () => {
      const blob = new Blob(chunks, { type: rec.mimeType || "video/webm" });
      if (blob.size === 0) return;
      void saveClip({ id: newId(), sessionId, itemId, createdAt: new Date().toISOString(), mime: blob.type, blob }).then(refresh);
    };
    recorder.current = rec;
    rec.start();
    setStartedAt(Date.now());
    setState("recording");
  };
  const stop = () => {
    recorder.current?.stop();
    setState("ready");
  };

  return (
    <Sheet open={open} onClose={onClose} title={t("workout.video.title")} description={t("workout.video.private")}>
      <div className="flex flex-col gap-4" data-testid="video-sheet">
        {state === "denied" ? (
          <p className="text-muted">{t("workout.video.denied")}</p>
        ) : (
          <>
            <video ref={preview} autoPlay playsInline muted className="aspect-[3/4] max-h-[45dvh] w-full rounded-xl bg-sunken object-cover" />
            {state === "recording" ? (
              <Button variant="danger" size="xl" fullWidth iconStart={<Square fill="currentColor" />} onClick={stop} data-testid="video-stop">
                {t("workout.video.stop")} · <Clock seconds={Math.floor((now - startedAt) / 1000)} className="text-xl" />
              </Button>
            ) : (
              <Button size="xl" fullWidth disabled={state !== "ready"} iconStart={<Circle fill="currentColor" />} onClick={record} data-testid="video-record">
                {t("workout.video.record")}
              </Button>
            )}
          </>
        )}
        {clips.length > 0 && (
          <section>
            <h3 className="font-sans text-sm font-bold text-muted">{t("workout.video.clips")}</h3>
            <ul className="mt-2 flex flex-col gap-4">
              {clips.map((clip) => (
                <ClipPlayer key={clip.id} clip={clip} onDelete={() => void deleteClip(sessionId, clip.id).then(refresh)} />
              ))}
            </ul>
          </section>
        )}
      </div>
    </Sheet>
  );
}
