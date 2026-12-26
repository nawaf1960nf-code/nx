"use client";

import { CircleCheck, CircleDashed, Flame, Trophy, UserPlus, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useLibrary } from "@/components/coach/hooks";
import { PageHeader } from "@/components/shell/page-header";
import { Button, Card, Dialog, EmptyState, Input, Skeleton, useToast } from "@/components/ui";
import { api } from "@/lib/auth/client";
import type { MessageKey } from "@/lib/i18n";
import { Num, useT } from "@/lib/i18n/react";
import { codeFromHash, hoursLeft, isInviteCode, NO_SHARES, normalizeInviteCode, type PartnerEvent, type PartnerInvitePeek, type PartnerLink, type PartnerOverview, type ShareFlags } from "@/lib/partner";
import { useUnit } from "@/lib/session/settings";
import { failMessage, InviteCodeCard, LoadError, Section, sharedList, ShareToggles, statusMessage, Weight } from "./parts";
import { useNow } from "@/lib/workout/hooks";
import { useClientValue, useRemote, type Remote } from "./use-remote";

type Status = { status?: string; code?: string; expires_at?: string };
const EVENT: Record<PartnerEvent["event"], MessageKey> = {
  invite_created: "partner.event.invite_created",
  invite_revoked: "partner.event.invite_revoked",
  link_started: "partner.event.link_started",
  shares_changed: "partner.event.shares_changed",
  viewed: "partner.event.viewed",
  link_ended: "partner.event.link_ended",
};

function Theirs({ link }: { link: PartnerLink }) {
  const { t, tn, date, pick } = useT();
  const unit = useUnit();
  const library = useLibrary();
  const th = link.theirs;
  if (link.suspended) return <p className="text-muted" data-testid="partner-theirs-suspended">{t("partner.theirs.suspended")}</p>;
  const nothing = th.today_done === undefined && th.streak === undefined && th.summary === undefined && th.prs === undefined;
  if (nothing) return <p className="text-muted" data-testid="partner-theirs-none">{t("partner.theirs.none")}</p>;
  return (
    <div className="flex flex-col gap-3" data-testid="partner-theirs">
      {th.today_done !== undefined && (
        <p className={th.today_done ? "flex items-center gap-2 font-medium text-success" : "flex items-center gap-2 text-muted"} data-testid="partner-today" data-done={th.today_done}>
          {th.today_done ? <CircleCheck className="size-5 shrink-0" aria-hidden="true" /> : <CircleDashed className="size-5 shrink-0" aria-hidden="true" />}
          {t(th.today_done ? "partner.theirs.today.done" : "partner.theirs.today.notYet")}
        </p>
      )}
      {th.streak !== undefined && (
        <p className="flex items-center gap-2" data-testid="partner-streak" data-streak={th.streak}>
          <Flame className="size-5 shrink-0 text-accent-graphic" aria-hidden="true" />
          {th.streak > 0 ? <>{t("partner.theirs.streak")} {tn("partner.count.days", th.streak)}</> : t("partner.theirs.streak.zero")}
        </p>
      )}
      {th.summary !== undefined &&
        (th.summary === null ? (
          <p className="text-muted">{t("partner.theirs.summary.none")}</p>
        ) : (
          <div className="rounded-lg bg-sunken px-4 py-3" data-testid="partner-summary">
            <p className="text-sm text-muted">{t("partner.theirs.summary")}</p>
            <p className="font-display font-bold"><bdi>{th.summary.title}</bdi></p>
            <p className="text-sm text-muted">
              {date(new Date(th.summary.started_at), { weekday: "short", day: "numeric", month: "short" })}
              {th.summary.duration_min !== null && <> · {tn("count.minutes", th.summary.duration_min)}</>} · {tn("count.exercises", th.summary.exercises)} · {tn("count.sets", th.summary.sets)}
            </p>
          </div>
        ))}
      {th.prs !== undefined && (
        <div data-testid="partner-prs">
          <p className="flex items-center gap-2 text-sm text-muted">
            <Trophy className="size-4 shrink-0" aria-hidden="true" />
            {t("partner.theirs.prs")}
          </p>
          {th.prs.length === 0 ? (
            <p className="text-muted">{t("partner.theirs.prs.none")}</p>
          ) : (
            <ul className="mt-1 flex flex-col divide-y divide-border">
              {th.prs.map((pr, i) => {
                const entry = library?.get(pr.exercise_id);
                return (
                  <li key={i} className="flex flex-wrap items-center justify-between gap-x-3 py-1.5">
                    <span className="min-w-0">{entry ? pick(entry.name) : <bdi dir="ltr">{pr.exercise_id}</bdi>}</span>
                    <span className="font-medium">
                      <Weight grams={pr.weight_g} unit={unit} />
                      {pr.reps !== null && <> × <Num value={pr.reps} /></>}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function LinkCard({ link, remote }: { link: PartnerLink; remote: Remote<PartnerOverview> }) {
  const { t, date } = useT();
  const toast = useToast();
  const [mine, setMine] = useState<ShareFlags>(link.mine);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const name = link.partner_name ?? t("partner.unnamed");

  const change = async (next: ShareFlags) => {
    const prev = mine;
    setMine(next);
    setSaving(true);
    const res = await api("/api/partner/link", { method: "PATCH", body: { linkId: link.id, shares: next } });
    setSaving(false);
    if (!res.ok) {
      setMine(prev);
      toast.show({ tone: "danger", message: failMessage(t, res) });
    }
    await remote.reload();
  };
  const end = async () => {
    setSaving(true);
    const res = await api("/api/partner/link", { method: "DELETE", body: { linkId: link.id } });
    setSaving(false);
    setConfirm(false);
    toast.show(res.ok ? { tone: "success", message: t("partner.end.done") } : { tone: "danger", message: failMessage(t, res) });
    await remote.reload();
  };

  return (
    <Card title={<bdi>{name}</bdi>} data-testid="partner-link" data-link={link.id}>
      <p className="-mt-2 mb-3 text-sm text-muted">{t("partner.since")} {date(new Date(link.since), { day: "numeric", month: "short", year: "numeric" })}</p>
      <h3 className="text-sm font-medium text-muted">{t("partner.theirs.title")}</h3>
      <div className="mt-2">
        <Theirs link={link} />
      </div>
      <h3 className="mt-5 text-sm font-medium text-muted">{t("partner.mine.title")}</h3>
      <div className="mt-2">
        <ShareToggles value={mine} onChange={(next) => void change(next)} disabled={saving} testId="partner-mine" />
      </div>
      <div className="mt-4">
        <Button variant="secondary" size="md" onClick={() => setConfirm(true)} data-testid="partner-end">
          {t("partner.end")}
        </Button>
      </div>
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={t("partner.end.title")}
        description={t("partner.end.body")}
        alert
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              {t("action.cancel")}
            </Button>
            <Button variant="danger" loading={saving} onClick={() => void end()} data-testid="partner-end-confirm">
              {t("partner.end")}
            </Button>
          </>
        }
      />
    </Card>
  );
}

function InviteSection({ remote }: { remote: Remote<PartnerOverview> }) {
  const { t } = useT();
  const toast = useToast();
  const [shares, setShares] = useState<ShareFlags>({ today: true, streak: false, summary: false, prs: false });
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState<{ code: string; expiresAt: string } | null>(null);
  const now = useNow(false);
  const invites = remote.data?.invites ?? [];

  const create = async () => {
    setBusy(true);
    const res = await api<Status>("/api/partner/invite", { method: "POST", body: { shares } });
    setBusy(false);
    if (!res.ok) return toast.show({ tone: "danger", message: failMessage(t, res) });
    if (res.data.status !== "ok" || !res.data.code || !res.data.expires_at) return toast.show({ tone: "danger", message: statusMessage(t, res.data.status) });
    setFresh({ code: res.data.code, expiresAt: res.data.expires_at });
    await remote.reload();
  };
  const revoke = async (inviteId: string) => {
    const res = await api("/api/partner/invite", { method: "DELETE", body: { inviteId } });
    if (!res.ok) toast.show({ tone: "danger", message: failMessage(t, res) });
    setFresh(null);
    await remote.reload();
  };

  return (
    <Section id="invite" title={t("partner.invite.title")} hint={t("partner.invite.hint")}>
      {fresh ? (
        <InviteCodeCard code={fresh.code} expiresAt={fresh.expiresAt} path="/partner" onDismiss={() => setFresh(null)} />
      ) : (
        <>
          <ShareToggles value={shares} onChange={setShares} testId="partner-invite-shares" />
          <Button size="lg" iconStart={<UserPlus />} className="mt-3" loading={busy} onClick={() => void create()} data-testid="partner-invite-create">
            {t("partner.invite.create")}
          </Button>
        </>
      )}
      {invites.length > 0 && (
        <div className="mt-4" data-testid="partner-invites">
          <h3 className="text-sm font-medium text-muted">{t("partner.invite.pending")}</h3>
          <ul className="mt-1 flex flex-col divide-y divide-border">
            {invites.map((inv) => (
              <li key={inv.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2" data-testid="partner-invite-row">
                <span className="min-w-0">
                  <span className="block">{sharedList(t, inv.shares)}</span>
                  <span className="block text-sm text-muted">{t("partner.invite.expires", { hours: hoursLeft(inv.expires_at, now) })}</span>
                </span>
                <Button variant="secondary" size="md" onClick={() => void revoke(inv.id)} data-testid="partner-invite-revoke">
                  {t("partner.invite.revoke")}
                </Button>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-sm text-muted">{t("partner.invite.codeOnce")}</p>
        </div>
      )}
    </Section>
  );
}

function AcceptSection({ remote }: { remote: Remote<PartnerOverview> }) {
  const { t } = useT();
  const toast = useToast();
  // هذا القسم يُرسم في المتصفح فقط (بعد تحميل البيانات): رمز وصل في جزء # من الرابط يُنقل للحقل.
  const [code, setCode] = useState(() => codeFromHash(window.location.hash) ?? "");
  const [shares, setShares] = useState<ShareFlags>(NO_SHARES);
  const [error, setError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    // ثم يُمسح من شريط العنوان والتاريخ.
    if (codeFromHash(window.location.hash)) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  // الخطوة الأولى لا تربط: تعرض صاحب الدعوة وما سيشاركه، ثم يقرر المستخدم.
  const [peek, setPeek] = useState<{ code: string; name: string | null; shares: ShareFlags } | null>(null);

  const check = async () => {
    const normalized = normalizeInviteCode(code);
    if (!isInviteCode(normalized)) return setError(t("partner.accept.format"));
    setError(undefined);
    setBusy(true);
    const res = await api<PartnerInvitePeek>("/api/partner/accept", { method: "PUT", body: { code: normalized } });
    setBusy(false);
    if (!res.ok) return setError(failMessage(t, res));
    if (res.data.status !== "ok" || !res.data.shares) return setError(statusMessage(t, res.data.status));
    setPeek({ code: normalized, name: res.data.inviter_name ?? null, shares: res.data.shares });
  };
  const accept = async () => {
    if (!peek) return;
    setError(undefined);
    setBusy(true);
    const res = await api<Status>("/api/partner/accept", { method: "POST", body: { code: peek.code, shares } });
    setBusy(false);
    if (!res.ok || res.data.status !== "ok") {
      setPeek(null);
      return setError(res.ok ? statusMessage(t, res.data.status) : failMessage(t, res));
    }
    setCode("");
    setPeek(null);
    setShares(NO_SHARES);
    toast.show({ tone: "success", message: t("partner.accept.done") });
    await remote.reload();
  };

  return (
    <Section id="accept" title={t("partner.accept.title")} hint={t("partner.accept.hint")}>
      {peek ? (
        <div className="rounded-xl border border-border-strong p-4" data-testid="partner-accept-peek">
          <h3 className="font-display text-lg font-bold">
            {t("partner.accept.from")} <bdi data-testid="partner-accept-name">{peek.name ?? t("partner.unnamed")}</bdi>
          </h3>
          <p className="mt-1" data-testid="partner-accept-their-shares">
            {t("partner.accept.theyShare")} {sharedList(t, peek.shares)}
          </p>
          <p className="mt-1 text-sm text-muted">{t("partner.accept.beforeYouAccept")}</p>
          <h4 className="mt-4 text-sm font-medium text-muted">{t("partner.accept.shares")}</h4>
          <div className="mt-2">
            <ShareToggles value={shares} onChange={setShares} testId="partner-accept-shares" />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="lg" loading={busy} onClick={() => void accept()} data-testid="partner-accept-submit">
              {t("partner.accept.submit")}
            </Button>
            <Button variant="secondary" size="lg" onClick={() => setPeek(null)} data-testid="partner-accept-cancel">
              {t("action.cancel")}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <Input label={t("partner.accept.code")} value={code} onChange={(e) => setCode(e.target.value)} dir="ltr" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} error={error} className="max-w-sm" data-testid="partner-accept-code" />
          <Button size="lg" className="mt-3" loading={busy} onClick={() => void check()} data-testid="partner-accept-check">
            {t("partner.accept.check")}
          </Button>
        </>
      )}
    </Section>
  );
}

function Log({ events }: { events: PartnerEvent[] }) {
  const { t, date } = useT();
  const rows = useMemo(() => events.slice(0, 40), [events]);
  return (
    <Section id="log" title={t("partner.log.title")} hint={t("partner.log.hint")}>
      {rows.length === 0 ? (
        <p className="text-muted">{t("partner.log.empty")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border" data-testid="partner-log">
          {rows.map((e, i) => (
            <li key={i} className="py-2" data-testid="partner-log-row" data-event={e.event}>
              <span className="block">
                {e.event === "link_ended" ? t(e.details.by_me ? "partner.event.link_ended.me" : "partner.event.link_ended.them") : t(EVENT[e.event])}
                {e.details.shares && (e.event === "shares_changed" || e.event === "link_started" || e.event === "invite_created") && <>: {sharedList(t, e.details.shares)}</>}
              </span>
              <span className="block text-sm text-muted">{date(new Date(e.at), { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function PartnerScreen() {
  const { t } = useT();
  const path = useClientValue<string | null>(() => `/api/partner?offset=${-new Date().getTimezoneOffset()}`, null);
  const remote = useRemote<PartnerOverview>(path);
  const data = remote.data;

  return (
    <div className="max-w-2xl" data-testid="partner-screen">
      <PageHeader title={t("partner.title")}>
        <p className="mt-1 text-muted">{t("partner.intro")}</p>
        <p className="mt-1 text-sm text-muted" data-testid="partner-never">{t("partner.never")}</p>
      </PageHeader>
      {!data && remote.error ? (
        <LoadError fail={remote.error} onRetry={() => void remote.reload()} />
      ) : !data ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <>
          <Section id="links" title={t("partner.links.title")}>
            {data.links.length === 0 ? (
              <EmptyState icon={<Users />} title={t("partner.links.empty.title")} body={t("partner.links.empty.body")} headingLevel={3} className="py-6" />
            ) : (
              <div className="flex flex-col gap-4">
                {data.links.map((l) => (
                  <LinkCard key={`${l.id}:${JSON.stringify(l.mine)}`} link={l} remote={remote} />
                ))}
              </div>
            )}
          </Section>
          <InviteSection remote={remote} />
          <AcceptSection remote={remote} />
          <Log events={data.events} />
        </>
      )}
    </div>
  );
}
