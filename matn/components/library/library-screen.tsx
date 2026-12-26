"use client";

import { SearchX, SlidersHorizontal, WifiOff, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AdSlot } from "@/components/shell/ad-slot";
import { PageHeader } from "@/components/shell/page-header";
import { Button, Chip, EmptyState, IconButton, Input, Sheet, Skeleton, SkeletonGroup } from "@/components/ui";
import type { ExerciseIndexEntry } from "@/lib/exercises";
import { useT } from "@/lib/i18n/react";
import { Stagger } from "@/components/ui/motion";
import { ExerciseRow } from "./exercise-row";
import { FiltersPanel } from "./filters-panel";
import { CATEGORY_LABEL, EMPTY_FILTERS, LIBRARY_CATEGORIES, countFilters, inCategory, type LibraryCategory, type LibraryFilters } from "./taxonomy";
import { useExerciseLibrary } from "./use-library";

/** عدد الصفوف المرسومة في كل دفعة: القائمة تكبر مع التمرير بدل رسم ألف صف مرة واحدة. */
const PAGE = 40;
const DEBOUNCE_MS = 160;
const STORE_KEY = "matn-library-view";

interface ViewState {
  query: string;
  category: LibraryCategory | null;
  filters: LibraryFilters;
  shown: number;
}

const INITIAL: ViewState = { query: "", category: null, filters: EMPTY_FILTERS, shown: PAGE };

function readStored(): ViewState {
  try {
    const raw = window.sessionStorage.getItem(STORE_KEY);
    if (!raw) return INITIAL;
    const parsed = JSON.parse(raw) as Partial<ViewState>;
    return { ...INITIAL, ...parsed, filters: { ...EMPTY_FILTERS, ...parsed.filters } };
  } catch {
    return INITIAL;
  }
}

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

export function LibraryScreen() {
  const { t, tn } = useT();
  const lib = useExerciseLibrary();
  // الحالة المحفوظة تُقرأ بعد التركيب (المتصفح فقط) حتى يطابق أول رسم ما أرسله السيرفر.
  const [view, setView] = useState<ViewState | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const sentinel = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage غير متاح وقت الرسم على السيرفر.
    setView(readStored());
  }, []);
  useEffect(() => {
    if (!view) return;
    try {
      window.sessionStorage.setItem(STORE_KEY, JSON.stringify(view));
    } catch {
      /* لا تخزين: الرجوع يبدأ من أول القائمة */
    }
  }, [view]);

  const current = view ?? INITIAL;
  const patch = useCallback((next: Partial<ViewState>) => setView((prev) => ({ ...(prev ?? INITIAL), shown: PAGE, ...next })), []);
  const query = useDebounced(current.query, DEBOUNCE_MS);

  const library = lib.status === "ready" ? lib.library : null;
  const results = useMemo<ExerciseIndexEntry[]>(() => {
    if (!library) return [];
    const { muscles, equipment, level, place } = current.filters;
    const found = library.search(query, {
      muscles: muscles.length ? muscles : undefined,
      equipment: equipment.length ? equipment : undefined,
      level: level ?? undefined,
      place: place ?? undefined,
    });
    const category = current.category;
    return category ? found.filter((entry) => inCategory(entry, category)) : found;
  }, [library, query, current.filters, current.category]);

  const shown = Math.min(current.shown, results.length);
  const hasMore = shown < results.length;
  const showMore = useCallback(() => setView((prev) => ({ ...(prev ?? INITIAL), shown: (prev ?? INITIAL).shown + PAGE })), []);

  useEffect(() => {
    const node = sentinel.current;
    if (!node || !hasMore) return;
    const observer = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && showMore(), { rootMargin: "900px 0px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, showMore, shown]);

  const activeFilters = countFilters(current.filters);
  const reset = () => patch({ query: "", category: null, filters: EMPTY_FILTERS });

  return (
    <>
      <PageHeader title={t("library.title")} />
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-10">
        <div className="min-w-0">
          <div className="sticky top-0 z-20 -mx-4 bg-bg px-4 pt-[max(0.5rem,var(--safe-top))] pb-2 sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:p-0">
            <div className="flex items-end gap-2">
              <Input
                label={t("library.search.label")}
                hideLabel
                type="search"
                inputMode="search"
                enterKeyHint="search"
                autoComplete="off"
                placeholder={t("library.search.placeholderShort")}
                value={current.query}
                onChange={(event) => patch({ query: event.target.value })}
                className="min-w-0 flex-1"
                trailing={current.query ? <IconButton label={t("library.search.clear")} icon={<X />} onClick={() => patch({ query: "" })} /> : undefined}
              />
              <Button
                variant="secondary"
                size="lg"
                className="shrink-0 px-4 lg:hidden"
                iconStart={<SlidersHorizontal />}
                onClick={() => setSheetOpen(true)}
                data-testid="open-filters"
              >
                {activeFilters ? t("library.filters.openCount", { n: activeFilters }) : t("library.filters.open")}
              </Button>
            </div>
            <div role="group" aria-label={t("library.category.label")} className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:px-0">
              <Chip selected={current.category === null} onClick={() => patch({ category: null })} className="shrink-0" data-category="all">
                {t("library.category.all")}
              </Chip>
              {LIBRARY_CATEGORIES.map((id) => (
                <Chip key={id} selected={current.category === id} onClick={() => patch({ category: current.category === id ? null : id })} className="shrink-0" data-category={id}>
                  {t(CATEGORY_LABEL[id])}
                </Chip>
              ))}
            </div>
          </div>

          {lib.status === "loading" && (
            <SkeletonGroup className="mt-4 flex flex-col gap-3">
              {Array.from({ length: 8 }, (_, i) => (
                <div key={i} className="flex items-center gap-3">
                  <Skeleton className="size-16" />
                  <div className="flex flex-1 flex-col gap-2">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3 w-1/3" />
                  </div>
                </div>
              ))}
            </SkeletonGroup>
          )}

          {lib.status === "error" && (
            <EmptyState
              icon={<WifiOff />}
              title={t("library.loadError.title")}
              body={t("library.loadError.body")}
              action={
                <Button variant="secondary" onClick={lib.retry}>
                  {t("action.retry")}
                </Button>
              }
            />
          )}

          {library && (
            <section aria-label={t("library.title")}>
              <p role="status" className="mt-3 mb-1 text-sm text-muted" data-testid="library-count" data-total={results.length}>
                {tn("count.exercises", results.length)}
              </p>
              {results.length === 0 ? (
                <EmptyState
                  icon={<SearchX />}
                  title={t("library.empty.title")}
                  body={t("library.empty.body")}
                  action={
                    <Button variant="secondary" onClick={reset}>
                      {t("library.empty.reset")}
                    </Button>
                  }
                />
              ) : (
                <Stagger as="ul" data-testid="library-list" className="divide-y divide-border">
                  {results.slice(0, shown).map((entry) => (
                    <li key={entry.id} className="[contain-intrinsic-size:auto_5.25rem] [content-visibility:auto]">
                      <ExerciseRow entry={entry} shared />
                    </li>
                  ))}
                </Stagger>
              )}
              {hasMore && (
                <div ref={sentinel} className="flex flex-col items-center gap-2 py-6">
                  <p className="text-sm text-muted">{t("library.results.status", { shown, total: results.length })}</p>
                  <Button variant="secondary" onClick={showMore}>
                    {t("library.results.more")}
                  </Button>
                </div>
              )}
              {!hasMore && results.length > 0 && <AdSlot placement="library-end" />}
            </section>
          )}
        </div>

        <aside className="sticky top-8 hidden max-h-[calc(100dvh-4rem)] overflow-y-auto plate rounded-xl p-5 lg:block" aria-label={t("library.filters.title")}>
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold">{t("library.filters.title")}</h2>
            {activeFilters > 0 && (
              <Button variant="ghost" className="-me-3" onClick={() => patch({ filters: EMPTY_FILTERS })}>
                {t("library.filters.clear")}
              </Button>
            )}
          </div>
          <FiltersPanel value={current.filters} onChange={(filters) => patch({ filters })} />
        </aside>
      </div>

      <Sheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={t("library.filters.title")}
        footer={
          <>
            <Button size="lg" fullWidth onClick={() => setSheetOpen(false)} data-testid="apply-filters">
              {tn("library.filters.show", results.length)}
            </Button>
            {activeFilters > 0 && (
              <Button variant="ghost" fullWidth onClick={() => patch({ filters: EMPTY_FILTERS })}>
                {t("library.filters.clear")}
              </Button>
            )}
          </>
        }
      >
        {sheetOpen && <FiltersPanel value={current.filters} onChange={(filters) => patch({ filters })} />}
      </Sheet>
    </>
  );
}
