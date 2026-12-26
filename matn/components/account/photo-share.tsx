"use client";

import { ImageUp, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { api, apiMessage } from "@/lib/auth/client";
import { newId } from "@/lib/db/ids";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/react";

interface Share {
  id: string;
  photo_id: string;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
}
interface ShareEvent {
  share_id: string | null;
  event: "created" | "viewed" | "revoked";
  at: string;
}

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_SIDE = 2000;
const BUCKET = "progress-photos";

/** يعيد ترميز الصورة عبر لوحة الرسم: يصغّرها ويُسقط كل البيانات المخفية (مكان التصوير، نوع الجهاز). */
async function reencode(file: File): Promise<Blob | null> {
  if (!file.type.startsWith("image/") || file.size > MAX_BYTES || typeof createImageBitmap !== "function") return null;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return null;
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.85));
}

export function PhotoShare() {
  const { t, date } = useT();
  const input = useRef<HTMLInputElement>(null);
  const [shares, setShares] = useState<Share[]>([]);
  const [events, setEvents] = useState<ShareEvent[]>([]);
  const [prefix, setPrefix] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: "danger" | "success"; text: string } | null>(null);
  // «الآن» يُقرأ عند كل تحميل للقائمة (لا داخل الرسم): المشاركة السارية = غير ملغاة ولم تنتهِ.
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    const res = await api<{ shares: Share[]; events: ShareEvent[]; uploadPrefix: string }>("/api/account/photo-share");
    if (!res.ok) return;
    setShares(res.data.shares);
    setEvents(res.data.events);
    setPrefix(res.data.uploadPrefix);
    setNow(Date.now());
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- تحميل أولي من السيرفر
    void load();
  }, [load]);

  const active = shares.find((s) => s.revoked_at === null && Date.parse(s.expires_at) > now) ?? null;
  const fmt = (iso: string) => date(new Date(iso), { dateStyle: "medium", timeStyle: "short" });

  const pick = async (file: File | undefined) => {
    if (!file || busy || !prefix) return;
    setNote(null);
    setBusy(true);
    try {
      const blob = await reencode(file);
      if (!blob) return setNote({ tone: "danger", text: t("account.share.tooBig") });
      const { getBrowserSupabase } = await import("@/lib/supabase/browser");
      const client = getBrowserSupabase();
      if (!client) return setNote({ tone: "danger", text: t("auth.api.not_configured") });
      const photoId = newId();
      const path = `${prefix}/${photoId}.jpg`;
      // الرفع بهوية المستخدم نفسه: سياسة المخزن تسمح بمجلده فقط.
      const up = await client.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: false });
      if (up.error) return setNote({ tone: "danger", text: t("auth.api.server") });
      const res = await api("/api/account/photo-share", { body: { photoId, extension: "jpg" } });
      if (!res.ok) {
        await client.storage.from(BUCKET).remove([path]);
        return setNote({ tone: "danger", text: res.error === "not_found" ? t("account.share.noSupport") : apiMessage(t, res) });
      }
      setNote({ tone: "success", text: t("account.share.shared") });
      await load();
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  const revoke = async () => {
    if (!active || busy) return;
    setBusy(true);
    setNote(null);
    const res = await api<{ fileRemoved: boolean }>("/api/account/photo-share", { method: "DELETE", body: { shareId: active.id } });
    setBusy(false);
    if (!res.ok) return setNote({ tone: "danger", text: apiMessage(t, res) });
    setNote(res.data.fileRemoved ? { tone: "success", text: t("account.share.revoked") } : { tone: "danger", text: t("account.share.revokedKeptFile") });
    await load();
  };

  return (
    <div className="flex flex-col gap-3" data-testid="photo-share">
      <p className="text-sm text-muted">{t("account.share.body")}</p>
      {active ? (
        <div className="flex flex-col gap-3 rounded-lg border border-border-strong bg-surface p-4">
          <p className="font-medium">{t("account.share.active", { time: fmt(active.expires_at) })}</p>
          <Button variant="danger" size="lg" iconStart={<Trash2 />} loading={busy} onClick={revoke}>
            {t("account.share.revoke")}
          </Button>
        </div>
      ) : (
        <>
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void pick(e.target.files?.[0])} />
          <Button variant="secondary" size="lg" iconStart={<ImageUp />} loading={busy} disabled={!prefix} onClick={() => input.current?.click()}>
            {busy ? t("account.share.uploading") : t("account.share.pick")}
          </Button>
        </>
      )}
      {note && (
        <p role={note.tone === "danger" ? "alert" : "status"} className={`text-sm font-medium ${note.tone === "danger" ? "text-danger" : "text-success"}`}>
          {note.text}
        </p>
      )}
      <div>
        <h3 className="text-sm font-bold text-muted">{t("account.share.log")}</h3>
        {events.length === 0 ? (
          <p className="text-sm text-subtle">{t("account.share.logEmpty")}</p>
        ) : (
          <ul className="mt-1 flex flex-col divide-y divide-border text-sm">
            {events.slice(0, 20).map((e, i) => (
              <li key={`${e.at}-${i}`} className="flex items-center justify-between gap-3 py-2">
                <span>{t(`account.share.event.${e.event}` as MessageKey)}</span>
                <bdi className="text-muted">{fmt(e.at)}</bdi>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
