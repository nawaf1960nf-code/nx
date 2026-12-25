"use client";

import { CalendarRange, Gauge, SendHorizontal, SlidersHorizontal, Trash2, Utensils } from "lucide-react";
import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { PageHeader } from "@/components/shell/page-header";
import { Button, ButtonLink, Dialog, IconButton, SkeletonGroup, Skeleton, cn, useToast } from "@/components/ui";
import { SAMPLE_QUESTION, SUGGESTED, buildAnswer, type Action, type Answer, type Part } from "@/lib/coach/answer";
import { QUESTION_MAX, appendChat, chatKey, clearChat, readMessages, type ChatMessage } from "@/lib/coach/chat";
import { matchIntent } from "@/lib/coach/intents";
import { shiftedStart } from "@/lib/coach/schedule";
import { getDb } from "@/lib/db";
import type { Localized } from "@/lib/domain/types";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/react";
import { useUnit } from "@/lib/session/settings";
import { useUserId } from "@/lib/session/user";
import { formatWeight } from "@/lib/units";
import { dateForDisplay } from "@/lib/workout/dates";
import { changeStartDate, useActiveProgram } from "@/lib/workout/program-state";
import { saveCalendar, saveModes, useCalendarState } from "./hooks";
import { ReasonLine } from "./reason";
import { useCoachContext } from "./use-coach-context";

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.round(Math.random() * 1e9)}`);

/** يحوّل جزء الجواب إلى نص بصيغة الخطاب ووحدة المستخدم. */
function usePartText(): (part: Extract<Part, { t: "text" }> | { key: MessageKey; vars?: Record<string, string | number>; names?: Record<string, Localized> }) => string {
  const { t, locale, date } = useT();
  const unit = useUnit();
  return useCallback(
    (part) => {
      const vars: Record<string, string | number> = { ...(part.vars ?? {}) };
      for (const [k, n] of Object.entries(part.names ?? {})) vars[k] = locale === "en" && n.en ? n.en : n.ar;
      if ("weights" in part) for (const [k, g] of Object.entries(part.weights ?? {})) vars[k] = formatWeight(g, unit, { withUnit: true, locale });
      if ("fineWeights" in part) for (const [k, g] of Object.entries(part.fineWeights ?? {})) vars[k] = formatWeight(g, unit, { withUnit: true, locale, step: 0.1 });
      if ("dates" in part) for (const [k, d] of Object.entries(part.dates ?? {})) vars[k] = date(dateForDisplay(d), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
      if ("keys" in part) for (const [k, key] of Object.entries(part.keys ?? {})) vars[k] = t(key);
      return t(part.key, vars);
    },
    [t, locale, date, unit],
  );
}

function AnswerBody({ answer }: { answer: Answer }) {
  const partText = usePartText();
  return (
    <div className="flex flex-col gap-2" data-intent={answer.intent}>
      {answer.parts.map((part, i) =>
        part.t === "reason" ? (
          <ReasonLine key={i} reason={part.reason} resolve={part} className="border-s-2 border-border-strong ps-3 text-sm text-muted" />
        ) : (
          <p key={i} className={cn(part.tone === "muted" && "text-sm text-muted", part.tone === "warn" && "rounded-md bg-danger-soft px-3 py-2 text-sm font-medium")} data-tone={part.tone ?? "normal"}>
            {partText(part)}
          </p>
        ),
      )}
    </div>
  );
}

const done = (key: MessageKey, vars?: Record<string, string | number>, names?: Record<string, Localized>): Answer => ({
  intent: "unknown",
  parts: [{ t: "text", key, ...(vars ? { vars } : {}), ...(names ? { names } : {}) }],
  actions: [],
});

const COACH_LINKS = [
  { href: "/calendar", label: "coach.links.calendar", Icon: CalendarRange },
  { href: "/nutrition", label: "coach.links.nutrition", Icon: Utensils },
  { href: "/coach/modes", label: "coach.links.modes", Icon: SlidersHorizontal },
  { href: "/coach/level", label: "coach.links.level", Icon: Gauge },
] as const;

export function CoachScreen() {
  const { t } = useT();
  const toast = useToast();
  const userId = useUserId();
  const ctx = useCoachContext();
  const active = useActiveProgram(userId);
  const calendar = useCalendarState(active?.record.id ?? null);
  const partText = usePartText();
  const stored = useLiveQuery(async () => readMessages((await getDb().meta.get(chatKey(userId)))?.value), [userId], undefined);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);
  const messages = stored ?? [];
  const lastId = messages.length ? messages[messages.length - 1].id : null;

  useEffect(() => {
    if (lastId) endRef.current?.scrollIntoView({ block: "end" });
  }, [lastId]);

  const ask = useCallback(
    async (raw: string) => {
      const question = raw.trim().slice(0, QUESTION_MAX);
      if (!question || !ctx || busy) return;
      setBusy(true);
      try {
        const answer = buildAnswer(matchIntent(question), ctx);
        const at = new Date().toISOString();
        await appendChat(userId, [
          { id: newId(), role: "user", at, text: question },
          { id: newId(), role: "coach", at, answer },
        ]);
        setDraft("");
      } catch {
        toast.show({ message: t("coach.saveError"), tone: "danger" });
      } finally {
        setBusy(false);
      }
    },
    [ctx, busy, userId, toast, t],
  );

  const run = useCallback(
    async (action: Exclude<Action, { a: "link" } | { a: "ask" }>) => {
      if (!ctx || busy) return;
      setBusy(true);
      try {
        let result: Answer;
        const modes = ctx.modes;
        if (action.a === "swap") {
          await saveModes(userId, { ...modes, swaps: { ...modes.swaps, [action.itemId]: action.toId } });
          result = done("coach.done.swap", undefined, { to: action.to, from: action.from });
        } else if (action.a === "unswap") {
          const swaps = { ...modes.swaps };
          delete swaps[action.itemId];
          await saveModes(userId, { ...modes, swaps });
          result = done("coach.done.unswap", undefined, { original: action.original });
        } else if (action.a === "shorten") {
          await saveModes(userId, { ...modes, shortTime: { on: true, minutes: action.minutes, onlyDate: ctx.today } });
          result = done("coach.done.shorten", { minutes: action.minutes });
        } else if (action.a === "travel") {
          await saveModes(userId, { ...modes, travel: { ...modes.travel, on: action.on } });
          result = done(action.on ? "coach.done.travelOn" : "coach.done.travelOff");
        } else if (action.a === "reorder") {
          if (!active || !calendar) throw new Error("no program");
          await saveCalendar(userId, { recordId: active.record.id, weekOverrides: { ...calendar.weekOverrides, [action.week]: action.order } });
          result = done("coach.done.reorder");
        } else {
          if (!active?.record.startedOn) throw new Error("no program");
          await changeStartDate(active.record.id, shiftedStart(active.record.startedOn, action.weeks));
          // الأسابيع تتحرك مع تاريخ البداية، فتعديلات الأسابيع القديمة لم تعد تخص نفس التواريخ.
          await saveCalendar(userId, { recordId: active.record.id, weekOverrides: {} });
          result = done("coach.done.shift");
        }
        await appendChat(userId, [{ id: newId(), role: "coach", at: new Date().toISOString(), answer: result }]);
      } catch {
        toast.show({ message: t("coach.done.error"), tone: "danger" });
      } finally {
        setBusy(false);
      }
    },
    [ctx, busy, userId, active, calendar, toast, t],
  );

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void ask(draft);
  };

  const clear = async () => {
    setConfirmClear(false);
    await clearChat(userId);
    toast.show({ message: t("coach.cleared") });
  };

  const suggestions = useMemo(() => SUGGESTED.map((id) => SAMPLE_QUESTION[id]).filter((k): k is MessageKey => Boolean(k)), []);

  const actionLabel = (action: Action): string => {
    switch (action.a) {
      case "link":
      case "ask":
        return partText({ key: action.label, names: action.names });
      case "swap":
        return partText({ key: "coach.act.swap", names: { to: action.to } });
      case "unswap":
        return partText({ key: "coach.act.unswap", names: { original: action.original } });
      case "shorten":
        return t("coach.act.shorten", { minutes: action.minutes });
      case "reorder":
        return t("coach.act.reorder");
      case "shift":
        return t("coach.act.shift");
      case "travel":
        return t(action.on ? "coach.act.travelOn" : "coach.act.travelOff");
    }
  };

  return (
    <div className="mx-auto flex max-w-2xl flex-col" data-testid="coach-screen" data-ready={ctx ? "true" : "false"}>
      <PageHeader
        title={t("coach.title")}
        trailing={messages.length > 0 ? <IconButton label={t("coach.clear")} icon={<Trash2 />} onClick={() => setConfirmClear(true)} data-testid="coach-clear" /> : undefined}
      >
        <p className="mt-1 text-muted">{t("coach.subtitle")}</p>
      </PageHeader>

      <nav aria-label={t("coach.links.title")} className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {COACH_LINKS.map(({ href, label, Icon }) => (
          <Link key={href} href={href} className="flex min-h-touch items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-sm font-medium leading-snug transition-ui hover:border-border-strong active:scale-[0.98]">
            <Icon className="size-5 shrink-0 text-muted" aria-hidden="true" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{t(label)}</span>
          </Link>
        ))}
      </nav>

      {stored === undefined ? (
        <SkeletonGroup>
          <Skeleton className="h-24 w-full rounded-xl" />
        </SkeletonGroup>
      ) : messages.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border-strong p-5" data-testid="coach-empty">
          <h2 className="font-display text-xl font-bold">{t("coach.empty.title")}</h2>
          <p className="mt-1 text-muted">{t("coach.empty.body")}</p>
          <p className="mt-2 text-sm text-subtle">{t("coach.offline.note")}</p>
        </div>
      ) : (
        <ol role="log" aria-label={t("coach.log")} aria-live="polite" className="flex flex-col gap-3" data-testid="coach-log">
          {messages.map((m: ChatMessage) => {
            const isLast = m.id === lastId;
            if (m.role === "user") {
              return (
                <li key={m.id} className="ms-auto max-w-[85%] rounded-2xl rounded-ee-sm bg-accent-soft px-4 py-2.5" data-role="user">
                  <span className="sr-only">{t("coach.you")}: </span>
                  <span dir="auto" className="[overflow-wrap:anywhere]">
                    {m.text}
                  </span>
                </li>
              );
            }
            return (
              <li key={m.id} className="me-auto w-full max-w-[92%] rounded-2xl rounded-es-sm border border-border bg-surface px-4 py-3" data-role="coach" data-last={isLast}>
                <span className="sr-only">{t("coach.coach")}: </span>
                {m.answer && <AnswerBody answer={m.answer} />}
                {m.answer && isLast && m.answer.actions.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={t("coach.actions")} data-testid="coach-actions">
                    {m.answer.actions.map((action, i) => {
                      const label = actionLabel(action);
                      if (action.a === "link") {
                        return (
                          <ButtonLink key={i} href={action.href} variant="secondary" size="md" data-action="link">
                            {label}
                          </ButtonLink>
                        );
                      }
                      if (action.a === "ask") {
                        return (
                          <Button key={i} variant="secondary" size="md" disabled={busy} onClick={() => void ask(label)} data-action="ask">
                            {label}
                          </Button>
                        );
                      }
                      return (
                        <Button key={i} variant="primary" size="md" disabled={busy} onClick={() => void run(action)} data-action={action.a}>
                          {label}
                        </Button>
                      );
                    })}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <div ref={endRef} className="h-px scroll-mb-40" />

      <section aria-label={t("coach.suggestions")} className="mt-4">
        <h2 className="text-sm font-medium text-muted">{t("coach.suggestions")}</h2>
        {/* مع محادثة قائمة: صف واحد يُمرَّر أفقيًا داخله حتى لا تدفع الأسئلة الجاهزة المحادثة للأعلى. */}
        <ul className={cn("mt-2 flex gap-2", messages.length > 0 ? "-mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" : "flex-wrap")} data-testid="coach-suggestions">
          {suggestions.map((key) => (
            <li key={key} className="shrink-0">
              <button
                type="button"
                disabled={!ctx || busy}
                onClick={() => void ask(t(key))}
                className="min-h-touch whitespace-nowrap rounded-full border border-border-strong bg-surface px-4 text-start text-sm font-medium transition-ui hover:border-fg active:scale-[0.98] disabled:opacity-60"
              >
                {t(key)}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <form onSubmit={onSubmit} className="sticky bottom-nav z-30 -mx-4 mt-4 flex items-end gap-2 border-t border-border bg-bg px-4 py-3 sm:mx-0 sm:px-0 lg:bottom-0" data-testid="coach-form">
        <label className="min-w-0 flex-1">
          <span className="sr-only">{t("coach.input.label")}</span>
          <input
            type="text"
            dir="auto"
            value={draft}
            maxLength={QUESTION_MAX}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t("coach.input.placeholder")}
            enterKeyHint="send"
            autoComplete="off"
            className="min-h-touch-lg w-full rounded-md border border-border-strong bg-surface px-4 placeholder:text-subtle hover:border-fg"
            data-testid="coach-input"
          />
        </label>
        <Button type="submit" size="lg" disabled={!ctx || busy || draft.trim().length === 0} iconStart={<SendHorizontal className="rtl:-scale-x-100" />} data-testid="coach-send">
          <span className="sr-only sm:not-sr-only">{t("coach.send")}</span>
        </Button>
      </form>

      <Dialog
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        title={t("coach.clear.title")}
        description={t("coach.clear.body")}
        alert
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirmClear(false)}>
              {t("action.cancel")}
            </Button>
            <Button variant="danger" onClick={() => void clear()} data-testid="coach-clear-confirm">
              {t("coach.clear.confirm")}
            </Button>
          </>
        }
      />
    </div>
  );
}
