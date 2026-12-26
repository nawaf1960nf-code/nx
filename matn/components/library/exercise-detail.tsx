"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, FileQuestion, Info, Languages, Scale, Wind, WifiOff, X as XIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { MUSCLE_NAMES, MUSCLE_SIDE } from "@/components/body/muscle-names";
import { ButtonLink, EmptyState, Skeleton, SkeletonGroup, Tag } from "@/components/ui";
import { NAV_BACK, SharedElement } from "@/components/ui/motion";
import type { Exercise, LoadType, MuscleId } from "@/lib/domain/types";
import { getExercise, getExerciseEntry, loadExerciseLibrary, resolveExerciseId, type ExerciseIndexEntry } from "@/lib/exercises";
import type { MessageKey } from "@/lib/i18n";
import { Ltr, useT } from "@/lib/i18n/react";
import { useFigureSex } from "@/lib/session/settings";
import { ExerciseHistory } from "./exercise-history";
import { ExerciseRow, LevelMark } from "./exercise-row";
import { equipmentKey } from "./taxonomy";

// العارض يعتمد على المتصفح من أول رسم (WebGL وقياس الجهاز): لا يُرسم على السيرفر.
const BodyViewer = dynamic(() => import("@/components/body/body-viewer"), { ssr: false });

const LOAD_KEY: Record<LoadType, MessageKey> = {
  barbell_total: "load.barbell_total",
  dumbbell_each: "load.dumbbell_each",
  machine: "load.machine",
  cable: "load.cable",
  bodyweight: "load.bodyweight",
  bodyweight_plus: "load.bodyweight_plus",
  assisted: "load.assisted",
  band: "load.band",
  time: "load.time",
  distance: "load.distance",
};

type Loaded =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "error" }
  | {
      status: "ready";
      entry: ExerciseIndexEntry;
      /** undefined = النصوص ما وصلت بعد، null = تعذّر تحميلها. */
      detail: Exercise | null | undefined;
      alternatives: ExerciseIndexEntry[];
      easier?: ExerciseIndexEntry;
      harder?: ExerciseIndexEntry;
    };

/** المعرّف من العنوان نفسه (لا من params) حتى يصلح هيكل الصفحة المخزّن لأي تمرين بدون نت. */
function idFromPath(pathname: string | null): string | null {
  const match = /^\/library\/([^/]+)\/?$/.exec(pathname ?? "");
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

function useExercise(id: string | null): Loaded {
  const router = useRouter();
  const [loaded, setLoaded] = useState<{ id: string | null; value: Loaded }>({ id, value: { status: "loading" } });
  const value: Loaded = loaded.id === id ? loaded.value : { status: "loading" };

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    const set = (next: Loaded) => !cancelled && setLoaded({ id, value: next });
    (async () => {
      try {
        const resolved = await resolveExerciseId(id);
        if (!resolved) return set({ status: "missing" });
        if (resolved !== id) {
          router.replace(`/library/${resolved}`);
          return;
        }
        const [entry, library] = await Promise.all([getExerciseEntry(resolved), loadExerciseLibrary()]);
        if (!entry) return set({ status: "missing" });
        const base = {
          status: "ready" as const,
          entry,
          alternatives: library.alternativesFor(entry.id, undefined, 6),
          easier: entry.easierId ? library.get(entry.easierId) : undefined,
          harder: entry.harderId ? library.get(entry.harderId) : undefined,
        };
        set({ ...base, detail: undefined });
        // النصوص الطويلة في حزمة منفصلة لكل عضلة؛ فشلها (بدون نت ولم تُفتح قبل) لا يخفي باقي الصفحة.
        const detail = await getExercise(resolved).catch(() => null);
        set({ ...base, detail: detail ?? null });
      } catch {
        set({ status: "error" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, router]);

  return value;
}

function BackLink() {
  const { t, dir } = useT();
  const Chevron = dir === "rtl" ? ChevronRight : ChevronLeft;
  return (
    <Link href="/library" transitionTypes={NAV_BACK} className="-ms-2 inline-flex min-h-touch items-center gap-1 rounded-md px-2 font-medium text-muted transition-ui hover:bg-sunken hover:text-fg">
      <Chevron className="size-5" aria-hidden="true" />
      {t("exercise.back")}
    </Link>
  );
}

function SectionTitle({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <h2 id={id} className="mb-3 font-display text-xl font-bold">
      {children}
    </h2>
  );
}

function Images({ entry }: { entry: ExerciseIndexEntry }) {
  const { t, pick } = useT();
  // صورة تعذّر تحميلها (بدون نت ولم تُخزَّن) تختفي بدل إطار مكسور.
  const [failed, setFailed] = useState<readonly string[]>([]);
  const images = entry.review.image ? entry.media.images.slice(0, 2).filter((src) => !failed.includes(src)) : [];
  if (images.length === 0) return null;
  const positions = [t("exercise.image.start"), t("exercise.image.end")];
  return (
    <section aria-label={t("exercise.images")} data-testid="exercise-images">
      <div className="grid grid-cols-2 gap-2">
        {images.map((src) => {
          const index = entry.media.images.indexOf(src);
          const figure = (
          <figure key={src} className="overflow-hidden rounded-xl bg-sunken shadow-plate">
            {/* eslint-disable-next-line @next/next/no-img-element -- نفس العنوان الذي يخزّنه الـ Service Worker للعمل بدون نت. */}
            <img
              src={src}
              alt={t("exercise.image.alt", { name: pick(entry.name), position: positions[index] })}
              width={720}
              height={480}
              decoding="async"
              onError={() => setFailed((list) => [...list, src])}
              className="aspect-[3/2] w-full object-cover"
            />
            {entry.media.images.length > 1 && <figcaption className="px-3 py-1.5 text-center text-sm font-medium text-muted">{positions[index]}</figcaption>}
          </figure>
          );
          return index === 0 ? (
            <SharedElement key={src} name={`exercise-${entry.id}`}>
              {figure}
            </SharedElement>
          ) : (
            figure
          );
        })}
      </div>
      <p className="mt-1.5 text-xs text-subtle">
        <Link href="/credits#images" className="inline-flex min-h-8 items-center underline underline-offset-2 hover:text-fg">
          {t("exercise.image.credit")}
        </Link>
      </p>
    </section>
  );
}

function StepList({ steps, ltr = false }: { steps: readonly string[]; ltr?: boolean }) {
  return (
    <ol className="flex flex-col gap-3" dir={ltr ? "ltr" : undefined} lang={ltr ? "en" : undefined}>
      {steps.map((step, index) => (
        <li key={index} className="flex gap-3">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-sunken font-display text-sm font-bold" aria-hidden="true">
            {index + 1}
          </span>
          <span className="min-w-0 pt-0.5">{step}</span>
        </li>
      ))}
    </ol>
  );
}

function HowTo({ entry, detail }: { entry: ExerciseIndexEntry; detail: Exercise | null | undefined }) {
  const { t, locale } = useT();
  if (detail === undefined) {
    return (
      <SkeletonGroup className="flex flex-col gap-3">
        <Skeleton className="h-5 w-1/2" />
        <Skeleton className="h-4" />
        <Skeleton className="h-4 w-5/6" />
        <Skeleton className="h-4 w-2/3" />
      </SkeletonGroup>
    );
  }
  if (detail === null) {
    return (
      <p className="flex items-start gap-2 rounded-xl bg-sunken p-4 text-muted" role="status">
        <WifiOff className="mt-1 size-5 shrink-0" aria-hidden="true" />
        {t("exercise.detailError")}
      </p>
    );
  }

  if (!entry.review.text) {
    const english = detail.steps?.en ?? [];
    return (
      <section aria-labelledby="howto-title" data-testid="exercise-unreviewed">
        <div className="mb-4 flex items-start gap-3 rounded-xl bg-info-soft p-4">
          <Info className="mt-0.5 size-5 shrink-0 text-info" aria-hidden="true" />
          <div className="min-w-0">
            <h2 id="howto-title" className="font-bold">
              {t("exercise.unreviewed.title")}
            </h2>
            <p className="mt-1 text-sm text-muted">{t("exercise.unreviewed.body")}</p>
          </div>
        </div>
        {english.length > 0 ? (
          <>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-muted">
              <Languages className="size-4" aria-hidden="true" />
              {t("exercise.original")}
            </h3>
            <div data-testid="exercise-steps-original">
              <StepList steps={english} ltr />
            </div>
          </>
        ) : (
          <p className="text-muted">{t("exercise.noSteps")}</p>
        )}
      </section>
    );
  }

  const steps = detail.steps?.[locale] ?? [];
  const mistakes = detail.mistakes?.[locale] ?? [];
  const breathing = detail.breathing?.[locale];
  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="howto-title" data-testid="exercise-steps">
        <SectionTitle id="howto-title">{t("exercise.howTo")}</SectionTitle>
        {steps.length > 0 ? <StepList steps={steps} /> : <p className="text-muted">{t("exercise.noSteps")}</p>}
      </section>
      {mistakes.length > 0 && (
        <section aria-labelledby="mistakes-title" data-testid="exercise-mistakes">
          <SectionTitle id="mistakes-title">{t("exercise.mistakes")}</SectionTitle>
          <ul className="flex flex-col gap-2.5">
            {mistakes.map((mistake, index) => (
              <li key={index} className="flex gap-3">
                <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-danger-soft text-danger" aria-hidden="true">
                  <XIcon className="size-4" strokeWidth={2.5} />
                </span>
                <span className="min-w-0">{mistake}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {breathing && (
        <section aria-labelledby="breathing-title" className="flex items-start gap-3 rounded-xl bg-sunken p-4" data-testid="exercise-breathing">
          <Wind className="mt-1 size-5 shrink-0 text-muted" aria-hidden="true" />
          <div>
            <h2 id="breathing-title" className="font-display font-bold">
              {t("exercise.breathing")}
            </h2>
            <p className="text-muted">{breathing}</p>
          </div>
        </section>
      )}
    </div>
  );
}

function MuscleTags({ title, muscles, tone }: { title: string; muscles: readonly MuscleId[]; tone: "accent" | "neutral" }) {
  const { locale } = useT();
  if (muscles.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-muted">{title}</span>
      {muscles.map((id) => (
        <Tag key={id} tone={tone} className={tone === "accent" ? "font-bold" : undefined}>
          {MUSCLE_NAMES[id][locale]}
        </Tag>
      ))}
    </div>
  );
}

function Muscles({ entry }: { entry: ExerciseIndexEntry }) {
  const { t } = useT();
  const sex = useFigureSex();
  const secondary = entry.secondary.filter((m) => !entry.primary.includes(m));
  const first = entry.primary[0];
  return (
    <section aria-labelledby="muscles-title" data-testid="exercise-muscles">
      <SectionTitle id="muscles-title">{t("exercise.muscles")}</SectionTitle>
      <div className="rounded-2xl bg-sunken p-2">
        <BodyViewer
          key={entry.id}
          sex={sex}
          highlight={{ primary: entry.primary, secondary }}
          initialSide={first ? MUSCLE_SIDE[first] : "front"}
          className="h-[22rem] lg:h-[26rem]"
        />
      </div>
      <div className="mt-3 flex flex-col gap-2">
        <MuscleTags title={t("exercise.muscles.primary")} muscles={entry.primary} tone="accent" />
        <MuscleTags title={t("exercise.muscles.secondary")} muscles={secondary} tone="neutral" />
        {!entry.review.muscles && <p className="text-xs text-subtle">{t("exercise.unreviewed.musclesNote")}</p>}
      </div>
    </section>
  );
}

function LoadLine({ entry }: { entry: ExerciseIndexEntry }) {
  const { t } = useT();
  return (
    <section aria-labelledby="load-title" className="flex items-start gap-3 rounded-xl border border-border p-4" data-testid="exercise-load">
      <Scale className="mt-1 size-5 shrink-0 text-muted" aria-hidden="true" />
      <div className="min-w-0">
        <h2 id="load-title" className="text-sm text-muted">
          {t("exercise.load.title")}
        </h2>
        <p className="font-bold" data-testid="load-line" data-load-type={entry.loadType}>
          {t(LOAD_KEY[entry.loadType])}
        </p>
        {entry.unilateral && <p className="mt-1 text-sm text-muted">{t("exercise.unilateral")}</p>}
      </div>
    </section>
  );
}

function Related({ loaded }: { loaded: Extract<Loaded, { status: "ready" }> }) {
  const { t } = useT();
  const { easier, harder, alternatives } = loaded;
  const others = alternatives.filter((alt) => alt.id !== easier?.id && alt.id !== harder?.id);
  if (!easier && !harder && others.length === 0) return null;
  return (
    <div className="flex flex-col gap-8">
      {(easier || harder) && (
        <section aria-labelledby="versions-title" data-testid="exercise-versions">
          <SectionTitle id="versions-title">{t("exercise.versions")}</SectionTitle>
          <ul className="divide-y divide-border">
            {easier && (
              <li>
                <p className="flex items-center gap-1.5 pt-2 text-sm font-medium text-muted">
                  <ArrowDown className="size-4" aria-hidden="true" />
                  {t("exercise.easier")}
                </p>
                <ExerciseRow entry={easier} />
              </li>
            )}
            {harder && (
              <li>
                <p className="flex items-center gap-1.5 pt-2 text-sm font-medium text-muted">
                  <ArrowUp className="size-4" aria-hidden="true" />
                  {t("exercise.harder")}
                </p>
                <ExerciseRow entry={harder} />
              </li>
            )}
          </ul>
        </section>
      )}
      {others.length > 0 && (
        <section aria-labelledby="alternatives-title" data-testid="exercise-alternatives">
          <SectionTitle id="alternatives-title">{t("exercise.alternatives")}</SectionTitle>
          <ul className="divide-y divide-border">
            {others.map((alt) => (
              <li key={alt.id}>
                <ExerciseRow entry={alt} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export function ExerciseDetailScreen() {
  const { t, pick, locale } = useT();
  const id = idFromPath(usePathname());
  const loaded = useExercise(id);

  if (loaded.status === "loading") {
    return (
      <SkeletonGroup className="flex flex-col gap-4">
        <Skeleton className="h-6 w-24" />
        <Skeleton className="h-10 w-3/4" />
        <Skeleton className="aspect-[3/1] w-full rounded-xl" />
        <Skeleton className="h-4" />
        <Skeleton className="h-4 w-5/6" />
      </SkeletonGroup>
    );
  }
  if (loaded.status === "missing" || loaded.status === "error") {
    return (
      <>
        <BackLink />
        <EmptyState
          icon={loaded.status === "missing" ? <FileQuestion /> : <WifiOff />}
          title={loaded.status === "missing" ? t("exercise.notFound.title") : t("library.loadError.title")}
          body={loaded.status === "missing" ? t("exercise.notFound.body") : t("library.loadError.body")}
          action={
            <ButtonLink href="/library" variant="secondary">
              {t("exercise.notFound.action")}
            </ButtonLink>
          }
        />
      </>
    );
  }

  const { entry, detail } = loaded;
  const other = locale === "ar" ? entry.name.en : entry.name.ar;
  // مكان الفيديو يظهر فقط لمقطع تم التحقق منه؛ لا يوجد أي مقطع موثّق حاليًا فلا يُرسم شيء (ولا صندوق فارغ).
  return (
    <article data-testid="exercise-detail" data-exercise-id={entry.id} data-reviewed={entry.review.text}>
      <BackLink />
      <header className="mt-1 mb-5">
        <h1 className="pb-[0.12em] font-display text-3xl font-extrabold">{pick(entry.name)}</h1>
        <p className="text-lg text-muted">{locale === "ar" ? <Ltr>{other}</Ltr> : <bdi lang="ar">{other}</bdi>}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Tag>{t(`kind.${entry.category}`)}</Tag>
          {entry.equipment.map((q) => (
            <Tag key={q}>{t(equipmentKey(q))}</Tag>
          ))}
          <span className="inline-flex min-h-7 items-center rounded-full bg-sunken px-3 text-muted">
            <LevelMark level={entry.level} showText />
          </span>
        </div>
      </header>

      {/* جوال: الشرح ثم العضلات والسجل ثم البدائل. كمبيوتر: الشرح والبدائل في عمود، والمجسم والسجل في عمود جانبي. */}
      <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-x-10">
        <div className="flex min-w-0 flex-col gap-8 lg:col-start-1">
          <Images entry={entry} />
          <HowTo entry={entry} detail={detail} />
        </div>
        <div className="flex min-w-0 flex-col gap-8 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <Muscles entry={entry} />
          <LoadLine entry={entry} />
          <ExerciseHistory exerciseId={entry.id} />
        </div>
        <div className="min-w-0 lg:col-start-1 lg:row-start-2">
          <Related loaded={loaded} />
        </div>
      </div>
    </article>
  );
}
