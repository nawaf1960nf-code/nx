"use client";

import { Check, Download } from "lucide-react";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Button, SegmentedControl, Sheet, useToast } from "@/components/ui";
import type { MessageKey } from "@/lib/i18n";
import { Num, useT } from "@/lib/i18n/react";
import { AndroidMenuArt, DesktopBarArt, InstallConfirmArt, IosAddArt, IosMenuArt, IosShareArt } from "./install-art";

export type InstallPlatform = "ios" | "android" | "desktop";

const DISMISSED_KEY = "matn-install-dismissed";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/* حالة صغيرة خارج رياكت: حدث التثبيت يصل مرة واحدة وقد يسبق تركيب أي شاشة. */
interface InstallState {
  open: boolean;
  prompt: BeforeInstallPromptEvent | null;
  installed: boolean;
}
let state: InstallState = { open: false, prompt: null, installed: false };
const SERVER_STATE: InstallState = state;
const listeners = new Set<() => void>();
function setState(patch: Partial<InstallState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || window.matchMedia("(display-mode: standalone)").matches || window.matchMedia("(display-mode: fullscreen)").matches;
}

export function detectPlatform(): InstallPlatform {
  if (typeof navigator === "undefined") return "desktop";
  const ua = navigator.userAgent;
  // آيباد الحديث يعرّف نفسه كماك؛ اللمس المتعدد يفرّقه.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/.test(ua)) return "android";
  return "desktop";
}

/** يفتح دليل التثبيت (من الإعدادات). لا يفعل شيئًا إن كان التطبيق مثبتًا. */
export function openInstallGuide(): void {
  if (!isStandalone()) setState({ open: true });
}

export function useInstallState(): { canPrompt: boolean; installed: boolean } {
  const current = useSyncExternalStore(
    subscribe,
    () => state,
    () => SERVER_STATE,
  );
  const standalone = useSyncExternalStore(
    () => () => {},
    isStandalone,
    () => false,
  );
  return { canPrompt: current.prompt !== null, installed: current.installed || standalone };
}

function Step({ n, text, art }: { n: number; text: string; art?: ReactNode }) {
  const { t } = useT();
  return (
    <li className="flex flex-col gap-2">
      <p className="flex items-start gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-fg font-display font-bold text-bg" aria-label={t("install.step", { n })}>
          <Num value={n} />
        </span>
        <span className="pt-0.5 font-medium">{text}</span>
      </p>
      {art && <div className="ps-11">{art}</div>}
    </li>
  );
}

const STEPS: Record<InstallPlatform, { text: MessageKey; art?: ReactNode }[]> = {
  ios: [
    { text: "install.ios.step1", art: <IosShareArt /> },
    { text: "install.ios.step2", art: <IosMenuArt /> },
    { text: "install.ios.step3", art: <IosAddArt /> },
  ],
  android: [
    { text: "install.android.step1", art: <AndroidMenuArt /> },
    { text: "install.android.step2" },
    { text: "install.android.step3", art: <InstallConfirmArt /> },
  ],
  desktop: [
    { text: "install.desktop.step1", art: <DesktopBarArt /> },
    { text: "install.desktop.step2", art: <InstallConfirmArt /> },
  ],
};

const NOTE: Partial<Record<InstallPlatform, MessageKey>> = { ios: "install.ios.otherBrowser", desktop: "install.desktop.safari" };

/**
 * يُركَّب مرة في الجذر: يلتقط حدث التثبيت في كروم، ويفتح الدليل تلقائيًا في أول زيارة
 * من سفاري آيفون خارج وضع التطبيق. لا يظهر أبدًا في الوضع المستقل.
 */
export function InstallGuideHost() {
  const { t } = useT();
  const toast = useToast();
  const current = useSyncExternalStore(
    subscribe,
    () => state,
    () => SERVER_STATE,
  );
  const [platform, setPlatform] = useState<InstallPlatform>("ios");

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault(); // نعرضه من زرنا بدل شريط كروم المفاجئ.
      setState({ prompt: event as BeforeInstallPromptEvent });
    };
    const onInstalled = () => setState({ prompt: null, installed: true, open: false });
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);

    // eslint-disable-next-line react-hooks/set-state-in-effect -- نوع الجهاز يُعرف في المتصفح فقط، بعد الترطيب.
    setPlatform(detectPlatform());
    let timer: number | undefined;
    if (detectPlatform() === "ios" && !isStandalone()) {
      let dismissed = false;
      try {
        dismissed = window.localStorage.getItem(DISMISSED_KEY) === "1";
      } catch {
        dismissed = true; // بلا تخزين لا نقدر نتذكر الإغلاق، فلا نزعج في كل زيارة.
      }
      if (!dismissed) timer = window.setTimeout(() => setState({ open: true }), 900);
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      window.clearTimeout(timer);
    };
  }, []);

  const close = () => {
    try {
      window.localStorage.setItem(DISMISSED_KEY, "1");
    } catch {
      /* لا تخزين */
    }
    setState({ open: false });
  };

  const promptInstall = async () => {
    const event = current.prompt;
    if (!event) return;
    await event.prompt();
    const choice = await event.userChoice;
    setState({ prompt: null });
    if (choice.outcome === "accepted") {
      toast.show({ message: t("install.accepted"), tone: "success" });
      close();
    }
  };

  const canPrompt = current.prompt !== null && platform !== "ios";

  return (
    <Sheet
      open={current.open}
      onClose={close}
      title={t("install.title")}
      description={t("install.why")}
      footer={
        <>
          {canPrompt && (
            <Button size="lg" fullWidth iconStart={<Download />} onClick={promptInstall}>
              {t("install.prompt.button")}
            </Button>
          )}
          <Button variant={canPrompt ? "ghost" : "secondary"} size="md" fullWidth iconStart={canPrompt ? undefined : <Check />} onClick={close}>
            {canPrompt ? t("install.later") : t("install.done")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4" data-testid="install-guide" data-platform={platform}>
        <SegmentedControl<InstallPlatform>
          label={t("install.platform.label")}
          value={platform}
          onChange={setPlatform}
          options={[
            { value: "ios", label: t("install.platform.ios") },
            { value: "android", label: t("install.platform.android") },
            { value: "desktop", label: t("install.platform.desktop") },
          ]}
        />
        <ol className="flex flex-col gap-5">
          {STEPS[platform].map((step, index) => (
            <Step key={step.text} n={index + 1} text={t(step.text)} art={step.art} />
          ))}
        </ol>
        {NOTE[platform] && <p className="text-sm text-muted">{t(NOTE[platform])}</p>}
      </div>
    </Sheet>
  );
}
