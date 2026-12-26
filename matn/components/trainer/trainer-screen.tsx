"use client";

import Link from "next/link";
import { UserPlus, Users } from "lucide-react";
import { useState } from "react";
import { InviteCodeCard, LoadError, Section } from "@/components/partner/parts";
import { useRemote, type Remote } from "@/components/partner/use-remote";
import { PageHeader } from "@/components/shell/page-header";
import { Button, Dialog, EmptyState, Input, Skeleton, Tag, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/react";
import { hoursLeft } from "@/lib/partner";
import { adherence, type TrainerState } from "@/lib/trainer";
import { useNow } from "@/lib/workout/hooks";
import { ClientPanel } from "./client-panel";
import { ScopeList, useAct } from "./shared";

const LINK = "flex min-h-touch-lg items-center justify-between gap-3 rounded-lg border border-border-strong bg-surface px-4 font-display font-bold transition-ui hover:bg-sunken";

function Enable({ remote }: { remote: Remote<TrainerState> }) {
  const { t } = useT();
  const act = useAct();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const enable = async () => {
    setBusy(true);
    const res = await act("/api/trainer", "POST", { name: name.trim() });
    setBusy(false);
    if (res) await remote.reload();
  };
  return (
    <Section id="enable" title={t("trainer.enable.title")} hint={t("trainer.enable.hint")}>
      <ScopeList bodyWeight={null} />
      <p className="mt-3 text-sm text-muted">{t("trainer.enable.noAdmin")}</p>
      <Input label={t("trainer.enable.name")} hint={t("trainer.enable.name.hint")} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="name" className="mt-4 max-w-sm" data-testid="trainer-name" />
      <Button size="lg" className="mt-3" loading={busy} onClick={() => void enable()} data-testid="trainer-enable">
        {t("trainer.enable.action")}
      </Button>
    </Section>
  );
}

function Dashboard({ state, remote, onOpen }: { state: Extract<TrainerState, { is_trainer: true }>; remote: Remote<TrainerState>; onOpen: (linkId: string) => void }) {
  const { t, date, num } = useT();
  const act = useAct();
  const now = useNow(false);
  const [fresh, setFresh] = useState<{ code: string; expiresAt: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const [confirmOff, setConfirmOff] = useState(false);
  const [turningOff, setTurningOff] = useState(false);
  const suspended = state.suspended_clients ?? 0;

  const disable = async () => {
    setTurningOff(true);
    const res = await act("/api/trainer", "DELETE", { confirm: true });
    setTurningOff(false);
    setConfirmOff(false);
    if (res) toast.show({ tone: "success", message: t("trainer.disable.done") });
    await remote.reload();
  };

  const create = async () => {
    setBusy(true);
    const res = await act<{ status?: string; code?: string; expires_at?: string }>("/api/trainer/invite", "POST", {});
    setBusy(false);
    if (res?.code && res.expires_at) setFresh({ code: res.code, expiresAt: res.expires_at });
    await remote.reload();
  };
  const revoke = async (inviteId: string) => {
    await act("/api/trainer/invite", "DELETE", { inviteId });
    setFresh(null);
    await remote.reload();
  };

  return (
    <>
      <p className="text-muted" data-testid="trainer-display-name">
        {t("trainer.dashboard.as")} <bdi className="font-medium text-fg">{state.display_name}</bdi>
      </p>
      <Section id="clients" title={t("trainer.clients.title")}>
        {state.clients.length === 0 ? (
          <EmptyState icon={<Users />} title={t("trainer.clients.empty.title")} body={t("trainer.clients.empty.body")} headingLevel={3} className="py-6" />
        ) : (
          <ul className="flex flex-col gap-2" data-testid="trainer-clients">
            {state.clients.map((c) => {
              const rate = adherence(c.done_28d, c.planned_per_week, 4);
              return (
                <li key={c.link_id}>
                  <button type="button" onClick={() => onOpen(c.link_id)} className="flex min-h-touch-lg w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border border-border-strong bg-surface px-4 py-3 text-start transition-ui hover:bg-sunken" data-testid="trainer-client" data-link={c.link_id} data-done28={c.done_28d}>
                    <span className="min-w-0">
                      <span className="block font-display font-bold"><bdi>{c.name ?? t("trainer.client.unnamed")}</bdi></span>
                      <span className="block text-sm text-muted">
                        {c.last_activity ? <>{t("trainer.clients.last")} {date(new Date(c.last_activity), { day: "numeric", month: "short" })}</> : t("trainer.clients.noActivity")}
                        {" · "}
                        {t("trainer.client.done28", { n: c.done_28d })}
                      </span>
                    </span>
                    <span className="flex flex-wrap items-center gap-2">
                      {rate !== null && (
                        <Tag tone={rate >= 0.75 ? "success" : "neutral"}>
                          {t("trainer.clients.adherence")} <bdi dir="ltr">{num(Math.round(rate * 100))}%</bdi>
                        </Tag>
                      )}
                      {c.body_weight && <Tag tone="info">{t("trainer.clients.weightShared")}</Tag>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {suspended > 0 && (
          <p className="mt-3 text-sm text-muted" data-testid="trainer-clients-suspended" data-count={suspended}>
            {t("trainer.clients.suspended")} <bdi dir="ltr">{num(suspended)}</bdi>
          </p>
        )}
      </Section>
      <Section id="invite" title={t("trainer.invite.title")} hint={t("trainer.invite.hint")}>
        {fresh ? (
          <InviteCodeCard code={fresh.code} expiresAt={fresh.expiresAt} path="/trainer/mine" onDismiss={() => setFresh(null)} />
        ) : (
          <Button size="lg" iconStart={<UserPlus />} loading={busy} onClick={() => void create()} data-testid="trainer-invite-create">
            {t("partner.invite.create")}
          </Button>
        )}
        {state.invites.length > 0 && (
          <ul className="mt-4 flex flex-col divide-y divide-border" data-testid="trainer-invites">
            {state.invites.map((inv) => (
              <li key={inv.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2" data-testid="trainer-invite-row">
                <span className="text-sm text-muted">{t("partner.invite.expires", { hours: hoursLeft(inv.expires_at, now) })}</span>
                <Button variant="secondary" size="md" onClick={() => void revoke(inv.id)} data-testid="trainer-invite-revoke">
                  {t("partner.invite.revoke")}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section id="disable" title={t("trainer.disable.action")}>
        <Button variant="secondary" size="md" onClick={() => setConfirmOff(true)} data-testid="trainer-disable">
          {t("trainer.disable.action")}
        </Button>
        <Dialog
          open={confirmOff}
          onClose={() => setConfirmOff(false)}
          title={t("trainer.disable.title")}
          description={t("trainer.disable.body")}
          alert
          actions={
            <>
              <Button variant="secondary" onClick={() => setConfirmOff(false)}>
                {t("action.cancel")}
              </Button>
              <Button variant="danger" loading={turningOff} onClick={() => void disable()} data-testid="trainer-disable-confirm">
                {t("trainer.disable.action")}
              </Button>
            </>
          }
        />
      </Section>
    </>
  );
}

export function TrainerScreen() {
  const { t } = useT();
  const remote = useRemote<TrainerState>("/api/trainer");
  const [client, setClient] = useState<string | null>(null);
  const state = remote.data;

  if (client) {
    return (
      <div className="max-w-2xl" data-testid="trainer-screen">
        <ClientPanel linkId={client} onBack={() => { setClient(null); void remote.reload(); }} />
      </div>
    );
  }
  return (
    <div className="max-w-2xl" data-testid="trainer-screen">
      <PageHeader title={t("trainer.title")}>
        <p className="mt-1 text-muted">{t("trainer.intro")}</p>
      </PageHeader>
      {!state && remote.error ? (
        <LoadError fail={remote.error} onRetry={() => void remote.reload()} />
      ) : !state ? (
        <Skeleton className="h-40 w-full" />
      ) : state.is_trainer ? (
        <Dashboard state={state} remote={remote} onOpen={setClient} />
      ) : (
        <Enable remote={remote} />
      )}
      <section className="border-t border-border py-6">
        <Link href="/trainer/mine" className={LINK} data-testid="trainer-to-mine">
          {t("trainer.mine.link")}
        </Link>
      </section>
    </div>
  );
}
