"use client";

import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { UserCheck } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { failMessage, LoadError, Section, statusMessage } from "@/components/partner/parts";
import { useRemote, type Remote } from "@/components/partner/use-remote";
import { PageHeader } from "@/components/shell/page-header";
import { Button, Card, Dialog, EmptyState, Input, Skeleton, Tag, Toggle, useToast } from "@/components/ui";
import { api } from "@/lib/auth/client";
import { getRepo } from "@/lib/db";
import type { Program } from "@/lib/domain/types";
import type { MessageKey } from "@/lib/i18n";
import { Num, useT } from "@/lib/i18n/react";
import { codeFromHash, isInviteCode, normalizeInviteCode } from "@/lib/partner";
import { getProgram } from "@/lib/programs";
import { useUserId } from "@/lib/session/user";
import { applyProposal, MAX_SHARED_WEIGHTS, parseAdjustments, proposalProgramId, readOutline, type MyTrainerLink, type MyTrainers, type TrainerEvent, type TrainerEventName } from "@/lib/trainer";
import { localDate } from "@/lib/workout/dates";
import { activateProgram, useActiveProgram, type ActiveProgram } from "@/lib/workout/program-state";
import { PROPOSAL_STATUS } from "./client-panel";
import { ScopeList, useAct, useExerciseName } from "./shared";

type Proposal = MyTrainerLink["proposals"][number];

const EVENT: Record<TrainerEventName, MessageKey> = {
  consented: "trainer.event.consented", consent_changed: "trainer.event.consent_changed", weights_shared: "trainer.event.weights_shared", viewed: "trainer.event.viewed",
  comment_added: "trainer.event.comment_added", comment_deleted: "trainer.event.comment_deleted", proposal_created: "trainer.event.proposal_created",
  proposal_withdrawn: "trainer.event.proposal_withdrawn", proposal_accepted: "trainer.event.proposal_accepted", proposal_declined: "trainer.event.proposal_declined", link_ended: "trainer.event.link_ended", trainer_renamed: "trainer.event.trainer_renamed",
};

/** آخر أوزان الجسم من الجهاز (تاريخ + وزن فقط، بلا قياسات ولا ملاحظات): هذا كل ما يُرسل للمدرب. */
async function latestWeights(userId: string): Promise<{ date: string; weightG: number }[]> {
  const rows = await getRepo().listRecords("bodyMetrics", userId);
  const byDate = new Map<string, number>();
  for (const r of [...rows].sort((a, b) => (a.measuredAt < b.measuredAt ? -1 : 1))) if (r.weightG !== null && r.weightG >= 20_000 && r.weightG <= 400_000) byDate.set(r.date, r.weightG);
  return [...byDate].sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, MAX_SHARED_WEIGHTS).map(([date, weightG]) => ({ date, weightG }));
}

function baseProgram(base: string, active: ActiveProgram | null | undefined): Program | null {
  if (base === "current") return active?.program ?? null;
  return getProgram(base.slice("builtin:".length)) ?? null;
}

function ProposalCard({ proposal, userId, active, remote }: { proposal: Proposal; userId: string; active: ActiveProgram | null | undefined; remote: Remote<MyTrainers> }) {
  const { t, date, pick, num } = useT();
  const toast = useToast();
  const act = useAct();
  const nameOf = useExerciseName();
  const [busy, setBusy] = useState(false);
  const adjustments = useMemo(() => parseAdjustments(proposal.adjustments), [proposal.adjustments]);
  const base = baseProgram(proposal.base, active);
  const outline = base ? readOutline(base) : null;
  const applied = useLiveQuery(async () => (await getRepo().listRecords("userPrograms", userId)).some((r) => (r.program as { id?: unknown } | null)?.id === proposalProgramId(proposal.id)), [userId, proposal.id], undefined);
  const preview = base && adjustments ? applyProposal(base, adjustments, { proposalId: proposal.id, title: proposal.title }) : null;

  /** ينشئ البرنامج الجديد محليًا ويفعّله؛ البرنامج السابق يُعطَّل ولا يُحذف. */
  const applyLocal = async (): Promise<boolean> => {
    if (!base || !adjustments || !preview) return false;
    const startedOn = proposal.base === "current" && active?.record.startedOn ? active.record.startedOn : localDate();
    await activateProgram(userId, preview.program, startedOn);
    return true;
  };
  const decide = async (accept: boolean) => {
    setBusy(true);
    try {
      if (!(await act("/api/trainer/proposal", "PATCH", { proposalId: proposal.id, accept }))) return;
      if (accept) {
        await applyLocal();
        toast.show({ tone: "success", message: t("trainer.proposal.applied") });
      }
      await remote.reload();
    } catch {
      toast.show({ tone: "danger", message: t("partner.error.server") });
    } finally {
      setBusy(false);
    }
  };
  const applyNow = async () => {
    setBusy(true);
    try {
      if (await applyLocal()) toast.show({ tone: "success", message: t("trainer.proposal.applied") });
    } catch {
      toast.show({ tone: "danger", message: t("partner.error.server") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="py-3" data-testid="my-proposal" data-status={proposal.status} data-applied={applied === true}>
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-display font-bold"><bdi>{proposal.title}</bdi></span>
        <Tag tone={proposal.status === "pending" ? "accent" : proposal.status === "accepted" ? "success" : "neutral"}>{t(PROPOSAL_STATUS[proposal.status])}</Tag>
      </p>
      <p className="text-sm text-muted">
        {date(new Date(proposal.created_at), { day: "numeric", month: "short" })} · {proposal.base === "current" ? t("trainer.proposal.base.current") : base ? pick(base.title) : t("trainer.proposal.base.unknown")}
      </p>
      {proposal.note && <p className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-sunken px-3 py-2"><bdi>{proposal.note}</bdi></p>}
      {(proposal.status === "pending" || (proposal.status === "accepted" && applied === false)) && (
        <>
          {!adjustments ? (
            <p className="mt-2 text-danger">{t("trainer.proposal.invalid")}</p>
          ) : !base || !outline ? (
            <p className="mt-2 text-muted" data-testid="my-proposal-nobase">{t(proposal.base === "current" ? "trainer.proposal.noCurrent" : "trainer.proposal.base.unknown")}</p>
          ) : (
            <div className="mt-2" data-testid="my-proposal-changes" data-count={adjustments.length}>
              <p className="text-sm font-medium text-muted">{adjustments.length === 0 ? t("trainer.proposal.asIs") : t("trainer.proposal.changes", { n: adjustments.length })}</p>
              <ul className="mt-1 flex list-disc flex-col gap-0.5 ps-5">
                {adjustments.slice(0, 40).map((a) => {
                  const day = outline.days.find((d) => d.id === a.dayId);
                  const item = day?.items.find((i) => i.id === a.itemId);
                  if (!day || !item) return <li key={`${a.dayId}:${a.itemId}`} className="text-muted">{t("trainer.proposal.skipped")}</li>;
                  return (
                    <li key={`${a.dayId}:${a.itemId}`} data-testid="my-proposal-change">
                      {pick(day.name)} · {nameOf(item.exerciseId, item.name)}:{" "}
                      <bdi dir="ltr">
                        {num(item.sets)}{item.reps ? `×${num(item.reps.min)}–${num(item.reps.max)}` : ""} → {num(a.sets)}
                        {item.reps ? `×${num(a.repsMin ?? item.reps.min)}–${num(a.repsMax ?? item.reps.max)}` : ""}
                      </bdi>
                    </li>
                  );
                })}
              </ul>
              {preview && preview.skipped.length > 0 && <p className="mt-1 text-sm text-muted">{t("trainer.proposal.skippedCount", { n: preview.skipped.length })}</p>}
            </div>
          )}
          <p className="mt-2 text-sm text-muted">{t("trainer.proposal.acceptHint")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {proposal.status === "pending" ? (
              <>
                {preview && (
                  <Button size="md" loading={busy} onClick={() => void decide(true)} data-testid="my-proposal-accept">
                    {t("trainer.proposal.accept")}
                  </Button>
                )}
                <Button variant="secondary" size="md" loading={busy && !preview} onClick={() => void decide(false)} data-testid="my-proposal-decline">
                  {t("trainer.proposal.decline")}
                </Button>
              </>
            ) : (
              preview && (
                <Button size="md" loading={busy} onClick={() => void applyNow()} data-testid="my-proposal-apply">
                  {t("trainer.proposal.applyHere")}
                </Button>
              )
            )}
          </div>
        </>
      )}
      {proposal.status === "accepted" && applied === true && <p className="mt-1 text-sm text-success" data-testid="my-proposal-applied">{t("trainer.proposal.appliedHere")}</p>}
    </li>
  );
}

function TrainerLinkCard({ link, userId, active, remote }: { link: MyTrainerLink; userId: string; active: ActiveProgram | null | undefined; remote: Remote<MyTrainers> }) {
  const { t, date } = useT();
  const toast = useToast();
  const act = useAct();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const sessions = useLiveQuery(() => getRepo().listRecords("sessions", userId, { includeDeleted: true }), [userId], undefined);
  const pushed = useRef(false);

  // المشاركة مفعّلة: الجهاز يرسل آخر الأوزان عند فتح الصفحة (المدرب لا يقرأ جدول القياسات نفسه أبدًا).
  useEffect(() => {
    if (!link.body_weight || pushed.current) return;
    pushed.current = true;
    void latestWeights(userId).then((rows) => api("/api/trainer/mine", { method: "PUT", body: { linkId: link.link_id, rows } }));
  }, [link.body_weight, link.link_id, userId]);

  const setWeight = async (on: boolean) => {
    setBusy(true);
    const ok = await act("/api/trainer/mine", "PATCH", { linkId: link.link_id, shareBodyWeight: on });
    if (ok && on) {
      pushed.current = true;
      await api("/api/trainer/mine", { method: "PUT", body: { linkId: link.link_id, rows: await latestWeights(userId) } });
    }
    if (ok && !on) pushed.current = false;
    setBusy(false);
    await remote.reload();
  };
  const end = async () => {
    setBusy(true);
    const ok = await act("/api/trainer/mine", "DELETE", { linkId: link.link_id });
    setBusy(false);
    setConfirm(false);
    if (ok) toast.show({ tone: "success", message: t("trainer.end.done") });
    await remote.reload();
  };

  return (
    <Card title={<bdi>{link.trainer_name ?? t("trainer.unnamed")}</bdi>} data-testid="my-trainer" data-link={link.link_id}>
      <p className="-mt-2 mb-3 text-sm text-muted">{t("partner.since")} {date(new Date(link.since), { day: "numeric", month: "short", year: "numeric" })}</p>
      <ScopeList bodyWeight={link.body_weight} />
      <div className="mt-3 rounded-xl border border-border-strong px-4" data-testid="my-trainer-weight" data-on={link.body_weight}>
        <Toggle label={t("trainer.consent.weight")} hint={t("trainer.consent.weight.hint")} checked={link.body_weight} disabled={busy} onChange={(on) => void setWeight(on)} />
      </div>

      <h3 className="mt-5 text-sm font-medium text-muted">{t("trainer.mine.proposals")}</h3>
      {link.proposals.length === 0 ? (
        <p className="text-muted">{t("trainer.mine.proposals.none")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {link.proposals.map((p) => (
            <ProposalCard key={p.id} proposal={p} userId={userId} active={active} remote={remote} />
          ))}
        </ul>
      )}

      <h3 className="mt-5 text-sm font-medium text-muted">{t("trainer.mine.comments")}</h3>
      {link.comments.length === 0 ? (
        <p className="text-muted">{t("trainer.mine.comments.none")}</p>
      ) : (
        <ul className="mt-1 flex flex-col gap-2" data-testid="my-comments">
          {link.comments.map((c) => {
            const session = sessions?.find((s) => s.id === c.session_id);
            return (
              <li key={c.id} className="rounded-lg bg-sunken px-3 py-2" data-testid="my-comment">
                <span className="block whitespace-pre-wrap break-words"><bdi>{c.body}</bdi></span>
                <span className="block text-sm text-muted">
                  {session ? (
                    <Link href={`/history/session?id=${session.id}`} className="underline underline-offset-2 hover:text-fg">
                      <bdi>{session.title}</bdi> · {date(new Date(session.startedAt), { day: "numeric", month: "short" })}
                    </Link>
                  ) : (
                    date(new Date(c.created_at), { day: "numeric", month: "short" })
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-5">
        <Button variant="secondary" size="md" onClick={() => setConfirm(true)} data-testid="my-trainer-end">
          {t("trainer.end.action")}
        </Button>
      </div>
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={t("trainer.end.confirm.title")}
        description={t("trainer.end.client.body")}
        alert
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              {t("action.cancel")}
            </Button>
            <Button variant="danger" loading={busy} onClick={() => void end()} data-testid="my-trainer-end-confirm">
              {t("trainer.end.action")}
            </Button>
          </>
        }
      />
    </Card>
  );
}

/** رمز ← اسم المدرب فقط ← شاشة موافقة تسرد ما سيراه ← «أوافق». لا رابط قبل الضغط على الموافقة. */
function Accept({ remote }: { remote: Remote<MyTrainers> }) {
  const { t } = useT();
  const toast = useToast();
  const [code, setCode] = useState(() => codeFromHash(window.location.hash) ?? "");
  const [error, setError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [peek, setPeek] = useState<{ code: string; trainerName: string | null } | null>(null);
  const [weight, setWeight] = useState(false);
  useEffect(() => {
    if (codeFromHash(window.location.hash)) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  const check = async () => {
    const normalized = normalizeInviteCode(code);
    if (!isInviteCode(normalized)) return setError(t("partner.accept.format"));
    setError(undefined);
    setBusy(true);
    const res = await api<{ status?: string; trainer_name?: string | null }>("/api/trainer/accept", { method: "PUT", body: { code: normalized } });
    setBusy(false);
    if (!res.ok) return setError(failMessage(t, res));
    if (res.data.status !== "ok") return setError(statusMessage(t, res.data.status));
    setWeight(false);
    setPeek({ code: normalized, trainerName: res.data.trainer_name ?? null });
  };
  const consent = async () => {
    if (!peek) return;
    setBusy(true);
    const res = await api<{ status?: string }>("/api/trainer/accept", { method: "POST", body: { code: peek.code, consent: true, shareBodyWeight: weight } });
    setBusy(false);
    if (!res.ok || res.data.status !== "ok") {
      setPeek(null);
      return setError(res.ok ? statusMessage(t, res.data.status) : failMessage(t, res));
    }
    setPeek(null);
    setCode("");
    toast.show({ tone: "success", message: t("trainer.consent.done") });
    await remote.reload();
  };

  return (
    <Section id="accept" title={t("trainer.accept.title")} hint={t("trainer.accept.hint")}>
      {peek ? (
        <div className="rounded-xl border border-border-strong p-4" data-testid="trainer-consent">
          <h3 className="font-display text-lg font-bold">
            {t("trainer.consent.title")} <bdi data-testid="trainer-consent-name">{peek.trainerName ?? t("trainer.unnamed")}</bdi>
          </h3>
          <p className="mt-1 text-sm text-muted">{t("trainer.consent.body")}</p>
          <div className="mt-3">
            <ScopeList bodyWeight={weight} />
          </div>
          <div className="mt-3 rounded-xl border border-border-strong px-4">
            <Toggle label={t("trainer.consent.weight")} hint={t("trainer.consent.weight.hint")} checked={weight} onChange={setWeight} data-testid="trainer-consent-weight" />
          </div>
          <p className="mt-3 text-sm text-muted">{t("trainer.consent.revocable")}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="lg" loading={busy} onClick={() => void consent()} data-testid="trainer-consent-agree">
              {t("trainer.consent.agree")}
            </Button>
            <Button variant="secondary" size="lg" onClick={() => setPeek(null)} data-testid="trainer-consent-cancel">
              {t("trainer.consent.cancel")}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <Input label={t("partner.accept.code")} value={code} onChange={(e) => setCode(e.target.value)} dir="ltr" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} error={error} className="max-w-sm" data-testid="trainer-accept-code" />
          <Button size="lg" className="mt-3" loading={busy} onClick={() => void check()} data-testid="trainer-accept-check">
            {t("trainer.accept.check")}
          </Button>
        </>
      )}
    </Section>
  );
}

function Log({ events }: { events: TrainerEvent[] }) {
  const { t, date } = useT();
  return (
    <Section id="log" title={t("trainer.log.title")} hint={t("trainer.log.hint")}>
      {events.length === 0 ? (
        <p className="text-muted">{t("partner.log.empty")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border" data-testid="my-trainer-log">
          {events.slice(0, 60).map((e, i) => (
            <li key={i} className="py-2" data-testid="my-trainer-log-row" data-event={e.event}>
              <span className="block">
                {e.event === "link_ended"
                  ? t(e.details.by === "trainer" ? "trainer.event.link_ended.trainer" : "trainer.event.link_ended.me")
                  : e.event === "consent_changed"
                    ? t(e.details.body_weight ? "trainer.event.consent_changed.on" : "trainer.event.consent_changed.off")
                    : t(EVENT[e.event])}
                {e.event === "weights_shared" && e.details.count !== undefined && <> (<Num value={e.details.count} />)</>}
                {e.event === "trainer_renamed" && e.details.to !== undefined && (
                  <>
                    {" "}
                    <bdi data-testid="my-trainer-renamed-to">{e.details.to}</bdi>
                    {e.details.from !== undefined && <span className="text-muted"> ({t("trainer.event.trainer_renamed.was")} <bdi>{e.details.from}</bdi>)</span>}
                  </>
                )}
              </span>
              <span className="block text-sm text-muted">{date(new Date(e.at), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function MineScreen() {
  const { t } = useT();
  const userId = useUserId();
  const active = useActiveProgram(userId);
  const remote = useRemote<MyTrainers>("/api/trainer/mine");
  const data = remote.data;

  return (
    <div className="max-w-2xl" data-testid="mine-screen">
      <PageHeader title={t("trainer.mine.title")}>
        <p className="mt-1 text-muted">{t("trainer.mine.intro")}</p>
      </PageHeader>
      {!data && remote.error ? (
        <LoadError fail={remote.error} onRetry={() => void remote.reload()} />
      ) : !data ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <>
          <Section id="links" title={t("trainer.mine.links")}>
            {data.links.length === 0 ? (
              <EmptyState icon={<UserCheck />} title={t("trainer.mine.empty.title")} body={t("trainer.mine.empty.body")} headingLevel={3} className="py-6" />
            ) : (
              <div className="flex flex-col gap-4">
                {data.links.map((l) => (
                  <TrainerLinkCard key={`${l.link_id}:${l.body_weight}`} link={l} userId={userId} active={active} remote={remote} />
                ))}
              </div>
            )}
          </Section>
          <Accept remote={remote} />
          <Log events={data.events} />
        </>
      )}
    </div>
  );
}
