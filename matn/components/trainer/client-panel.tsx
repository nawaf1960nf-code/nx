"use client";

import { ChevronLeft, ChevronRight, Trash2, Trophy } from "lucide-react";
import { useId, useState } from "react";
import { LoadError, Section, Weight } from "@/components/partner/parts";
import { useRemote } from "@/components/partner/use-remote";
import { Button, IconButton, Skeleton, Tag } from "@/components/ui";
import type { MessageKey } from "@/lib/i18n";
import { Num, useT } from "@/lib/i18n/react";
import { useUnit } from "@/lib/session/settings";
import { adherence, readOutline, type ClientSession, type ClientSet, type ClientView, type ProposalStatus, type TrainerComment } from "@/lib/trainer";
import { formatClock } from "@/lib/workout/timer";
import { ProposalEditor } from "./proposal-editor";
import { TEXTAREA, useAct, useExerciseName } from "./shared";

export const PROPOSAL_STATUS: Record<ProposalStatus, MessageKey> = { pending: "trainer.proposal.status.pending", accepted: "trainer.proposal.status.accepted", declined: "trainer.proposal.status.declined", withdrawn: "trainer.proposal.status.withdrawn" };

function SetText({ set }: { set: ClientSet }) {
  const { t } = useT();
  const unit = useUnit();
  return (
    <span className="whitespace-nowrap" data-testid="client-set" data-weight={set.weight_g ?? ""} data-reps={set.reps ?? ""}>
      {set.weight_g !== null && set.weight_g > 0 && <Weight grams={set.weight_g} unit={unit} />}
      {set.weight_g !== null && set.weight_g > 0 && set.reps !== null && " × "}
      {set.reps !== null && <Num value={set.reps} />}
      {set.duration_sec !== null && (
        <>
          {" "}
          <bdi dir="ltr">{formatClock(set.duration_sec)}</bdi>
        </>
      )}
      {set.distance_m !== null && (
        <>
          {" "}
          <Num value={set.distance_m} /> {t("trainer.unit.m")}
        </>
      )}
      {set.kind === "warmup" && <span className="text-muted"> ({t("dataio.kind.warmup")})</span>}
      {set.is_pr && <Trophy className="ms-1 inline size-4 text-accent-graphic" aria-label={t("trainer.client.pr")} />}
    </span>
  );
}

function SessionCard({ linkId, session, comments, onChange }: { linkId: string; session: ClientSession; comments: TrainerComment[]; onChange: () => Promise<void> }) {
  const { t, tn, date } = useT();
  const act = useAct();
  const nameOf = useExerciseName();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const groups: { exerciseId: string; sets: ClientSet[] }[] = [];
  for (const s of session.sets) {
    const last = groups[groups.length - 1];
    if (last && last.exerciseId === s.exercise_id) last.sets.push(s);
    else groups.push({ exerciseId: s.exercise_id, sets: [s] });
  }
  const minutes = session.ended_at ? Math.max(0, Math.round((Date.parse(session.ended_at) - Date.parse(session.started_at)) / 60_000)) : null;

  const add = async () => {
    if (body.trim().length === 0) return;
    setBusy(true);
    const res = await act("/api/trainer/comment", "POST", { linkId, sessionId: session.id, body: body.trim() });
    setBusy(false);
    if (res) {
      setBody("");
      await onChange();
    }
  };
  const remove = async (commentId: string) => {
    if (await act("/api/trainer/comment", "DELETE", { commentId })) await onChange();
  };

  return (
    <li className="py-3" data-testid="client-session" data-session={session.id}>
      <button type="button" className="flex min-h-touch w-full flex-wrap items-center justify-between gap-x-3 text-start" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)} data-testid="client-session-toggle">
        <span className="min-w-0">
          <span className="block font-display font-bold"><bdi>{session.title}</bdi></span>
          <span className="block text-sm text-muted">
            {date(new Date(session.started_at), { weekday: "short", day: "numeric", month: "short" })}
            {minutes !== null && <> · {tn("count.minutes", minutes)}</>} · {tn("count.sets", session.sets.length)}
            {session.status === "abandoned" && <> · {t("trainer.client.abandoned")}</>}
          </span>
        </span>
        {comments.length > 0 && <Tag tone="info">{t("trainer.client.commentCount", { n: comments.length })}</Tag>}
      </button>
      {open && (
        <div id={id} className="mt-2 flex flex-col gap-3">
          {groups.length === 0 ? (
            <p className="text-muted">{t("trainer.client.noSets")}</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {groups.map((g, i) => (
                <li key={i}>
                  <span className="font-medium">{nameOf(g.exerciseId)}</span>
                  <span className="flex flex-wrap gap-x-3 text-sm">
                    {g.sets.map((s, j) => (
                      <SetText key={j} set={s} />
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {comments.length > 0 && (
            <ul className="flex flex-col gap-2" data-testid="client-comments">
              {comments.map((c) => (
                <li key={c.id} className="flex items-start justify-between gap-2 rounded-lg bg-sunken px-3 py-2" data-testid="client-comment">
                  <span className="min-w-0">
                    <span className="block whitespace-pre-wrap break-words"><bdi>{c.body}</bdi></span>
                    <span className="block text-sm text-muted">{date(new Date(c.created_at), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
                  </span>
                  <IconButton label={t("trainer.comment.delete")} icon={<Trash2 />} onClick={() => void remove(c.id)} data-testid="client-comment-delete" />
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-c`} className="text-sm font-medium">{t("trainer.comment.label")}</label>
            <textarea id={`${id}-c`} rows={2} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} className={TEXTAREA} data-testid="client-comment-input" />
            <div>
              <Button variant="secondary" size="md" loading={busy} onClick={() => void add()} data-testid="client-comment-send">
                {t("trainer.comment.send")}
              </Button>
            </div>
            <p className="text-sm text-muted">{t("trainer.comment.hint")}</p>
          </div>
        </div>
      )}
    </li>
  );
}

export function ClientPanel({ linkId, onBack }: { linkId: string; onBack: () => void }) {
  const { t, date, pick, num, dir } = useT();
  const act = useAct();
  const nameOf = useExerciseName();
  const unit = useUnit();
  const remote = useRemote<ClientView>(`/api/trainer/client?link=${linkId}`);
  const [editing, setEditing] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const Back = dir === "rtl" ? ChevronRight : ChevronLeft;
  const view = remote.data;
  const outline = view?.program ? readOutline(view.program.program) : null;
  const done28 = view ? view.weekly_done.filter((w) => w.weeks_ago < 4).reduce((s, w) => s + w.done, 0) : 0;
  const rate = view ? adherence(done28, view.planned_per_week, 4) : null;

  return (
    <div data-testid="client-panel" data-link={linkId}>
      <button type="button" onClick={onBack} className="mb-2 inline-flex min-h-touch items-center gap-1 text-muted hover:text-fg" data-testid="client-back">
        <Back className="size-5" aria-hidden="true" />
        {t("trainer.clients.title")}
      </button>
      {!view && remote.error ? (
        <LoadError fail={remote.error} onRetry={() => void remote.reload()} />
      ) : !view ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <>
          <h2 className="font-display text-2xl font-extrabold" data-testid="client-name"><bdi>{view.name ?? t("trainer.client.unnamed")}</bdi></h2>
          <p className="mt-1 text-sm text-muted">{t(view.body_weight_shared ? "trainer.client.scope.withWeight" : "trainer.client.scope")}</p>

          <Section id="adherence" title={t("trainer.client.adherence")}>
            <p data-testid="client-adherence" data-done={done28} data-planned={view.planned_per_week ?? ""}>
              {t("trainer.client.done28", { n: done28 })}
              {rate !== null && view.planned_per_week !== null ? (
                <> · {t("trainer.client.planned", { n: view.planned_per_week })} · <bdi dir="ltr">{num(Math.round(rate * 100))}%</bdi></>
              ) : (
                <> · {t("trainer.client.noPlan")}</>
              )}
            </p>
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
              {[0, 1, 2, 3].map((w) => (
                <li key={w}>
                  {t(w === 0 ? "trainer.client.week.this" : "trainer.client.week.ago", { n: w })}: <Num value={view.weekly_done.find((x) => x.weeks_ago === w)?.done ?? 0} />
                </li>
              ))}
            </ul>
          </Section>

          <Section id="program" title={t("trainer.client.program")}>
            {!outline ? (
              <p className="text-muted" data-testid="client-program-none">{t("trainer.client.program.none")}</p>
            ) : (
              <div data-testid="client-program">
                <p className="font-display font-bold">{pick(outline.title)}</p>
                <ul className="mt-1 flex flex-col gap-2">
                  {outline.days.map((d) => (
                    <li key={d.id}>
                      <span className="font-medium">{pick(d.name)}</span>
                      <span className="block text-sm text-muted">
                        {d.items.length === 0
                          ? t("trainer.program.dayEmpty")
                          : d.items.map((it, i) => (
                              <span key={it.id}>
                                {i > 0 && "، "}
                                {nameOf(it.exerciseId, it.name)} <bdi dir="ltr">{num(it.sets)}{it.reps ? `×${num(it.reps.min)}–${num(it.reps.max)}` : ""}</bdi>
                              </span>
                            ))}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Section>

          <Section id="proposals" title={t("trainer.proposal.section")} hint={t("trainer.proposal.section.hint")}>
            {view.proposals.length > 0 && (
              <ul className="mb-3 flex flex-col divide-y divide-border" data-testid="client-proposals">
                {view.proposals.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2" data-testid="client-proposal" data-status={p.status}>
                    <span className="min-w-0">
                      <span className="block font-medium"><bdi>{p.title}</bdi></span>
                      <span className="block text-sm text-muted">{t(PROPOSAL_STATUS[p.status])} · {date(new Date(p.created_at), { day: "numeric", month: "short" })}</span>
                    </span>
                    {p.status === "pending" && (
                      <Button variant="secondary" size="md" onClick={() => void act("/api/trainer/proposal", "DELETE", { proposalId: p.id }).then(() => remote.reload())} data-testid="client-proposal-withdraw">
                        {t("trainer.proposal.withdraw")}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {editing ? (
              <ProposalEditor linkId={linkId} current={outline} onCancel={() => setEditing(false)} onSent={() => { setEditing(false); void remote.reload(); }} />
            ) : (
              <Button variant="secondary" size="lg" onClick={() => setEditing(true)} data-testid="proposal-open">
                {t("trainer.proposal.open")}
              </Button>
            )}
          </Section>

          <Section id="sessions" title={t("trainer.client.sessions")}>
            {view.sessions.length === 0 ? (
              <p className="text-muted" data-testid="client-sessions-none">{t("trainer.client.sessions.none")}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border">
                {view.sessions.map((s) => (
                  <SessionCard key={s.id} linkId={linkId} session={s} comments={view.comments.filter((c) => c.session_id === s.id)} onChange={remote.reload} />
                ))}
              </ul>
            )}
          </Section>

          <Section id="prs" title={t("trainer.client.prs")}>
            {view.prs.length === 0 ? (
              <p className="text-muted">{t("trainer.client.prs.none")}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border" data-testid="client-prs">
                {view.prs.map((pr, i) => (
                  <li key={i} className="flex flex-wrap items-center justify-between gap-x-3 py-1.5">
                    <span className="min-w-0">{nameOf(pr.exercise_id)}</span>
                    <span className="font-medium">
                      {pr.weight_g !== null && <Weight grams={pr.weight_g} unit={unit} />}
                      {pr.reps !== null && <> × <Num value={pr.reps} /></>}
                      <span className="ms-2 text-sm font-normal text-muted">{date(new Date(pr.performed_at), { day: "numeric", month: "short" })}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {view.body_weights !== undefined && (
            <Section id="weights" title={t("trainer.client.weights")} hint={t("trainer.client.weights.hint")}>
              {view.body_weights.length === 0 ? (
                <p className="text-muted">{t("trainer.client.weights.none")}</p>
              ) : (
                <ul className="flex flex-col divide-y divide-border" data-testid="client-weights">
                  {view.body_weights.map((w) => (
                    <li key={w.date} className="flex items-center justify-between gap-3 py-1.5" data-testid="client-weight" data-grams={w.weight_g}>
                      <span>{date(new Date(`${w.date}T12:00:00`), { day: "numeric", month: "short", year: "numeric" })}</span>
                      <span className="font-medium"><Weight grams={w.weight_g} unit={unit} /></span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          )}

          <Section id="end" title={t("trainer.end.title")}>
            {confirmEnd ? (
              <div className="flex flex-wrap items-center gap-2">
                <p className="basis-full">{t("trainer.end.trainer.body")}</p>
                <Button variant="danger" size="md" onClick={() => void act("/api/trainer/mine", "DELETE", { linkId }).then((r) => r && onBack())} data-testid="client-end-confirm">
                  {t("trainer.end.action")}
                </Button>
                <Button variant="secondary" size="md" onClick={() => setConfirmEnd(false)}>
                  {t("action.cancel")}
                </Button>
              </div>
            ) : (
              <Button variant="secondary" size="md" onClick={() => setConfirmEnd(true)} data-testid="client-end">
                {t("trainer.end.action")}
              </Button>
            )}
          </Section>
        </>
      )}
    </div>
  );
}
