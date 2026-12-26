"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Hand, ListChecks, SearchX, SlidersHorizontal, Sparkles, X } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { MUSCLE_NAMES, isMuscleId } from "@/components/body/muscle-names";
import { MuscleList } from "@/components/body/muscle-list";
import { ExerciseRow } from "@/components/library/exercise-row";
import { FiltersPanel } from "@/components/library/filters-panel";
import { EMPTY_FILTERS, countFilters, usesWeights, type LibraryFilters } from "@/components/library/taxonomy";
import { useExerciseLibrary } from "@/components/library/use-library";
import { isRouteReady } from "@/components/shell/nav";
import { PageHeader } from "@/components/shell/page-header";
import { Button, EmptyState, SegmentedControl, Sheet, Skeleton, cn, useToast } from "@/components/ui";
import { getRepo } from "@/lib/db";
import type { EquipmentId, Level, MuscleId, ProgramDay } from "@/lib/domain/types";
import { buildWorkoutFromMuscles, formatReason, type Reason, type ReasonVariant } from "@/lib/engine";
import type { ExerciseIndexEntry } from "@/lib/exercises";
import type { Voice } from "@/lib/i18n";
import { useT } from "@/lib/i18n/react";
import { useFigureSex } from "@/lib/session/settings";
import { useUserId } from "@/lib/session/user";
import { ADHOC_START_HREF, savePendingDay } from "@/lib/workout/adhoc";
import { dayNameFor, programFromDay } from "./day-utils";
import { SavedWorkouts } from "./saved-workouts";
import { useTokenColor } from "./use-token-color";
import { useUserLevel } from "@/components/coach/hooks";
import { WeekMapPanel, useWeekData } from "./week-map";
import { WorkoutPreview } from "./workout-preview";

// العارض يعتمد على المتصفح من أول رسم (WebGL وقياس الجهاز): لا يُرسم على السيرفر.
const BodyViewer = dynamic(() => import("@/components/body/body-viewer"), {
  ssr: false,
  loading: () => <Skeleton className="size-full rounded-xl" />,
});

type Mode = "pick" | "week";
type Iron = "all" | "with" | "without";
const MINUTES = [30, 45, 60] as const;
const RESULTS_PAGE = 24;
const DEFAULT_LEVEL: Level = "intermediate";
const VARIANT: Record<Voice, ReasonVariant> = { "ar-m": "arM", "ar-f": "arF", en: "en" };
/** معدات فلتر شاشة الجسم (البنش أداة مساعدة فلا يُعرض كاختيار). */
const BODY_EQUIPMENT: readonly EquipmentId[] = ["barbell", "dumbbell", "machine", "cable", "smith", "kettlebell", "ez_bar", "band", "bodyweight", "pullup_bar"];

interface Preview {
  day: ProgramDay;
  warnings: string[];
  /** معرّف السجل إن كان التمرين محفوظًا من قبل (فتح من «تماريني المحفوظة»). */
  savedId: string | null;
}

export function BodyScreen() {
  const { t, tn, voice, locale, dir } = useT();
  const toast = useToast();
  const router = useRouter();
  const userId = useUserId();
  const sex = useFigureSex();
  const lib = useExerciseLibrary();
  const library = lib.status === "ready" ? lib.library : null;
  const heatColor = useTokenColor("--accent");

  const [mode, setMode] = useState<Mode>("pick");
  const [selected, setSelected] = useState<MuscleId[]>([]);
  const [iron, setIron] = useState<Iron>("all");
  const [filters, setFilters] = useState<LibraryFilters>(EMPTY_FILTERS);
  const [minutes, setMinutes] = useState<(typeof MINUTES)[number]>(45);
  const [shown, setShown] = useState(RESULTS_PAGE);
  const [filterSheet, setFilterSheet] = useState(false);
  const [listSheet, setListSheet] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const week = useWeekData(library);
  // حد الصعوبة الافتراضي من مستوى المستخدم؛ «متوسط» فقط إذا لم نعرفه.
  const defaultLevel: Level = useUserLevel()?.level ?? DEFAULT_LEVEL;

  const toggle = useCallback((id: MuscleId) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]));
    setShown(RESULTS_PAGE);
    setBuildError(null);
  }, []);

  const matchesUi = useCallback(
    (entry: ExerciseIndexEntry) => {
      if (iron === "with" && !usesWeights(entry)) return false;
      if (iron === "without" && usesWeights(entry)) return false;
      if (filters.equipment.length && !filters.equipment.some((q) => entry.equipment.includes(q))) return false;
      if (filters.level && entry.level !== filters.level) return false;
      return true;
    },
    [iron, filters],
  );

  const results = useMemo(() => {
    if (!library || selected.length === 0) return [];
    // ترتيب المكتبة حسب مطابقة العضلات؛ هنا تمارين القوة قبل اللياقة والإطالة (الفرز ثابت فيبقى ترتيب المطابقة).
    const rank = (entry: ExerciseIndexEntry) => (entry.category === "strength" ? 0 : 1);
    return library
      .byMuscles(selected)
      .filter(matchesUi)
      .sort((a, b) => rank(a) - rank(b));
  }, [library, selected, matchesUi]);

  const reasonText = useCallback(
    (reason: Reason) =>
      formatReason(reason, VARIANT[voice], {
        resolveVar: (name, value) => (name === "muscle" && typeof value === "string" && isMuscleId(value) ? MUSCLE_NAMES[value][locale] : undefined),
      }),
    [voice, locale],
  );

  const build = () => {
    if (!library) return;
    // المحرك يختار من التمارين التي تطابق فلاتر الشاشة فقط؛ المستوى المختار حدّ أعلى للصعوبة.
    const level = filters.level ?? defaultLevel;
    const result = buildWorkoutFromMuscles({
      muscles: selected,
      minutes,
      goal: "general",
      level,
      place: "gym",
      equipment: [],
      injuries: [],
      dislikedExerciseIds: [],
      exercises: library.all().filter((entry) => matchesUi({ ...entry, level: filters.level ?? entry.level })),
      id: `w${Date.now().toString(36)}`,
    });
    if (!result.ok) {
      setBuildError(reasonText(result.reason));
      return;
    }
    setBuildError(null);
    setPreview({ day: { ...result.day, name: dayNameFor(selected) }, warnings: result.warnings.map(reasonText), savedId: null });
    window.scrollTo({ top: 0 });
  };

  const workoutReady = isRouteReady("workout");
  const start = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      await savePendingDay(preview.day);
      router.push(ADHOC_START_HREF);
    } catch {
      toast.show({ message: t("preview.saveFailed"), tone: "danger" });
      setBusy(false);
    }
  };
  const save = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      await getRepo().createRecord("userPrograms", userId, {
        program: programFromDay(preview.day, filters.level ?? defaultLevel),
        active: false,
        startedOn: null,
        weekOrder: null,
      });
      toast.show({ message: t("preview.saved"), tone: "success" });
      setPreview(null);
      setSelected([]);
    } catch {
      toast.show({ message: t("preview.saveFailed"), tone: "danger" });
    } finally {
      setBusy(false);
    }
  };

  const Back = dir === "rtl" ? ChevronRight : ChevronLeft;
  const filterCount = countFilters(filters);
  const figureProps =
    mode === "week"
      ? { heat: week?.heat, colors: heatColor ? { heat: heatColor } : undefined }
      : preview
        ? { highlight: { primary: preview.day.focus, secondary: [] } }
        : { selected, onToggle: toggle };

  return (
    <>
      <PageHeader title={t("bodyScreen.title")}>
        <SegmentedControl<Mode>
          label={t("bodyScreen.mode.label")}
          value={mode}
          onChange={setMode}
          className="mt-3 max-w-md"
          options={[
            { value: "pick", label: t("bodyScreen.mode.pick"), icon: <Hand /> },
            { value: "week", label: t("bodyScreen.mode.week"), icon: <ListChecks /> },
          ]}
        />
      </PageHeader>

      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start lg:gap-10" data-testid="body-screen" data-mode={mode}>
        {/* المسرح: المجسم هو البطل. على الكمبيوتر يثبت في جهة والنتائج في الأخرى. */}
        {/* على الجوال: المجسم يصغر بعد أول اختيار حتى تظهر النتائج، ويختفي في المعاينة (قائمة تحتاج المساحة). */}
        <div className={cn("lg:sticky lg:top-8", mode === "pick" && preview && "hidden lg:block")}>
          <div className="rounded-2xl bg-sunken p-2">
            <BodyViewer
              key={sex}
              sex={sex}
              className={cn(
                "transition-[height] duration-300 motion-reduce:transition-none lg:h-[min(70dvh,38rem)]",
                mode === "pick" && selected.length > 0 ? "h-[min(40dvh,22rem)] min-h-[16rem]" : "h-[min(52dvh,30rem)] min-h-[20rem]",
              )}
              {...figureProps}
            />
          </div>
          {mode === "pick" && !preview && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted">{t("pick.hint")}</p>
              <Button variant="ghost" className="max-w-full px-3" onClick={() => setListSheet(true)} data-testid="open-muscle-list">
                {t("pick.list.show")}
              </Button>
            </div>
          )}
        </div>

        <div className="min-w-0">
          {mode === "week" ? (
            <WeekMapPanel data={week} onPick={() => setMode("pick")} />
          ) : preview && library ? (
            <section aria-labelledby="preview-title">
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="-ms-2 inline-flex min-h-touch items-center gap-1 rounded-md px-2 font-medium text-muted transition-ui hover:bg-sunken hover:text-fg"
                data-testid="preview-back"
              >
                <Back className="size-5" aria-hidden="true" />
                {t("preview.back")}
              </button>
              <h2 id="preview-title" className="mb-3 font-display text-2xl font-bold">
                {preview.day.name[locale]}
              </h2>
              <WorkoutPreview
                day={preview.day}
                library={library}
                warnings={preview.warnings}
                onChange={(day) => setPreview({ ...preview, day })}
                primary={workoutReady ? { kind: "start", busy, onClick: start } : preview.savedId ? null : { kind: "save", busy, onClick: save }}
                note={workoutReady ? undefined : t("preview.save.note")}
              />
            </section>
          ) : (
            <div className="flex flex-col gap-5">
              {selected.length === 0 ? (
                <>
                  <EmptyState icon={<Hand />} title={t("pick.empty.title")} body={t("pick.empty.body")} className="rounded-2xl border border-border" />
                  <SavedWorkouts onOpen={(record, day) => setPreview({ day, warnings: [], savedId: record.id })} />
                </>
              ) : (
                <>
                  <section aria-label={t("pick.selected")}>
                    <ul className="flex flex-wrap gap-2" data-testid="selected-muscles" data-ids={selected.join(",")}>
                      {selected.map((id) => (
                        <li key={id}>
                          <button
                            type="button"
                            onClick={() => toggle(id)}
                            aria-label={t("pick.remove", { muscle: MUSCLE_NAMES[id][locale] })}
                            className="inline-flex min-h-touch items-center gap-2 rounded-full bg-accent-soft ps-4 pe-3 font-bold text-accent-ink transition-ui hover:brightness-95 active:scale-[0.97]"
                          >
                            {MUSCLE_NAMES[id][locale]}
                            <X className="size-4" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                      <li>
                        <Button variant="ghost" className="px-3" onClick={() => setSelected([])}>
                          {t("pick.clear")}
                        </Button>
                      </li>
                    </ul>
                  </section>

                  <div className="flex flex-wrap items-center gap-2">
                    <SegmentedControl<Iron>
                      label={t("pick.filter.iron.label")}
                      value={iron}
                      onChange={(value) => {
                        setIron(value);
                        setShown(RESULTS_PAGE);
                      }}
                      className="min-w-[16rem] flex-1"
                      options={[
                        { value: "all", label: t("pick.filter.iron.all") },
                        { value: "with", label: t("pick.filter.iron.with") },
                        { value: "without", label: t("pick.filter.iron.without") },
                      ]}
                    />
                    <Button variant="secondary" iconStart={<SlidersHorizontal />} onClick={() => setFilterSheet(true)} data-testid="open-body-filters">
                      {filterCount ? t("pick.filter.moreCount", { n: filterCount }) : t("pick.filter.more")}
                    </Button>
                  </div>

                  <section aria-labelledby="results-title">
                    <div className="flex items-baseline justify-between gap-3">
                      <h2 id="results-title" className="font-display text-xl font-bold">
                        {t("pick.results.title")}
                      </h2>
                      <p role="status" className="shrink-0 text-sm text-muted" data-testid="body-results-count" data-total={results.length}>
                        {library ? tn("count.exercises", results.length) : t("a11y.loading")}
                      </p>
                    </div>
                    {library && results.length === 0 ? (
                      <EmptyState headingLevel={3} icon={<SearchX />} title={t("pick.results.none.title")} body={t("pick.results.none.body")} />
                    ) : (
                      <ul className="mt-1 divide-y divide-border" data-testid="body-results">
                        {results.slice(0, shown).map((entry) => (
                          <li key={entry.id}>
                            <ExerciseRow entry={entry} />
                          </li>
                        ))}
                      </ul>
                    )}
                    {results.length > shown && (
                      <div className="flex justify-center py-4">
                        <Button variant="secondary" onClick={() => setShown((n) => n + RESULTS_PAGE)}>
                          {t("library.results.more")}
                        </Button>
                      </div>
                    )}
                  </section>

                  {/* الفعل الأساسي مثبت فوق الشريط السفلي: في متناول الإبهام مهما طالت القائمة. */}
                  <div className="sticky bottom-[calc(var(--nav-h)+var(--safe-bottom)+0.5rem)] z-10 rounded-2xl bg-raised p-3 shadow-e3 lg:bottom-4">
                    {buildError && (
                      <p role="alert" className="mb-2 text-sm font-medium text-danger">
                        {t("preview.buildFailed")}: {buildError}
                      </p>
                    )}
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <SegmentedControl<(typeof MINUTES)[number]>
                        label={t("pick.build.minutes")}
                        value={minutes}
                        onChange={setMinutes}
                        className="sm:w-56"
                        options={MINUTES.map((value) => ({ value, label: t("pick.build.minutesValue", { n: value }) }))}
                      />
                      <Button size="lg" fullWidth iconStart={<Sparkles />} onClick={build} disabled={!library} data-testid="build-workout" className="sm:flex-1">
                        {t("pick.build")}
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <Sheet
        open={filterSheet}
        onClose={() => setFilterSheet(false)}
        title={t("pick.filter.title")}
        footer={
          <>
            <Button size="lg" fullWidth onClick={() => setFilterSheet(false)}>
              {t("pick.filter.apply")}
            </Button>
            {filterCount > 0 && (
              <Button variant="ghost" fullWidth onClick={() => setFilters(EMPTY_FILTERS)}>
                {t("library.filters.clear")}
              </Button>
            )}
          </>
        }
      >
        {filterSheet && (
          <FiltersPanel
            value={filters}
            hide={["muscles", "place"]}
            equipment={BODY_EQUIPMENT}
            onChange={(next) => {
              setFilters(next);
              setShown(RESULTS_PAGE);
            }}
          />
        )}
      </Sheet>

      <Sheet
        open={listSheet}
        onClose={() => setListSheet(false)}
        title={t("pick.list.title")}
        footer={
          <Button size="lg" fullWidth onClick={() => setListSheet(false)}>
            {t("pick.list.done")}
          </Button>
        }
      >
        {listSheet && <MuscleList selected={selected} onToggle={toggle} mode="visible" />}
      </Sheet>
    </>
  );
}
