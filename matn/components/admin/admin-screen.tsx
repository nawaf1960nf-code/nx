"use client";

import { Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { PageHeader } from "@/components/shell/page-header";
import { Button, Dialog, Input, Skeleton, Tabs, Tag, Toggle, useToast } from "@/components/ui";
import { api, apiMessage, fieldMessage } from "@/lib/auth/client";
import { formatSaudiPhone } from "@/lib/auth/phone";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/react";

/**
 * لوحة المالك. كل ما هنا عرض فقط: كل نداء يتحقق من المالك في السيرفر ثم في القاعدة،
 * ولا يوجد أي مسار يعيد تمارين أو قياسات أو صور أو دورة مستخدم.
 */

interface Overview {
  settings: { signupOpen: boolean; indexingAllowed: boolean };
  stats: Record<string, number>;
}
interface Account {
  id: string;
  email: string | null;
  fullName: string | null;
  phone: string | null;
  role: string;
  disabledAt: string | null;
  createdAt: string;
  lastSeenAt: string | null;
  emailConfirmed: boolean;
}
interface Override {
  exerciseId: string;
  data: { hidden?: boolean; nameAr?: string; instructionsAr?: string; youtubeId?: string };
}
interface Share {
  id: string;
  fullName: string | null;
  expiresAt: string;
}
interface AuditEvent {
  id: number;
  at: string;
  action: string;
}

const STAT_KEYS = ["accounts", "confirmed", "disabled", "new_7d", "new_30d", "active_7d", "workouts", "workouts_7d", "sets", "active_photo_shares"] as const;

function Loading() {
  const { t } = useT();
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label={t("admin.loading")}>
      <Skeleton className="h-14" />
      <Skeleton className="h-14" />
    </div>
  );
}

function Failed({ retry }: { retry: () => void }) {
  const { t } = useT();
  return (
    <div className="flex flex-col items-start gap-3">
      <p role="alert" className="font-medium text-danger">
        {t("admin.loadFailed")}
      </p>
      <Button variant="secondary" size="lg" onClick={retry}>
        {t("account.retry")}
      </Button>
    </div>
  );
}

function useLoad<T>(path: string): { data: T | null; failed: boolean; reload: () => void; setData: (next: T) => void } {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(() => {
    setFailed(false);
    void api<T>(path).then((res) => {
      if (res.ok) setData(res.data);
      else setFailed(true);
    });
  }, [path]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- تحميل أولي من السيرفر
    reload();
  }, [reload]);
  return { data, failed, reload, setData };
}

function OverviewTab() {
  const { t, num } = useT();
  const toast = useToast();
  const { data, failed, reload, setData } = useLoad<Overview>("/api/admin/overview");
  const [saving, setSaving] = useState(false);

  const change = async (patch: { signupOpen?: boolean; indexingAllowed?: boolean }) => {
    if (!data || saving) return;
    setSaving(true);
    const res = await api<{ settings: Overview["settings"] }>("/api/admin/settings", { body: patch });
    setSaving(false);
    if (!res.ok) return toast.show({ message: t("admin.settings.failed"), tone: "danger" });
    setData({ ...data, settings: res.data.settings });
    toast.show({ message: t("admin.settings.saved"), tone: "success" });
  };

  if (failed) return <Failed retry={reload} />;
  if (!data) return <Loading />;
  return (
    <div className="flex flex-col gap-6">
      <div className="divide-y divide-border rounded-lg border border-border bg-surface px-4">
        <Toggle label={t("admin.settings.signup")} hint={t("admin.settings.signup.hint")} checked={data.settings.signupOpen} disabled={saving} onChange={(v) => void change({ signupOpen: v })} />
        <Toggle label={t("admin.settings.indexing")} hint={t("admin.settings.indexing.hint")} checked={data.settings.indexingAllowed} disabled={saving} onChange={(v) => void change({ indexingAllowed: v })} />
      </div>
      <section aria-labelledby="admin-stats">
        <h2 id="admin-stats" className="font-display text-lg font-bold">
          {t("admin.stats.title")}
        </h2>
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {STAT_KEYS.map((key) => (
            <div key={key} className="rounded-lg border border-border bg-surface p-3">
              <dt className="text-sm text-muted">{t(`admin.stats.${key}` as MessageKey)}</dt>
              <dd className="font-display text-2xl font-extrabold">
                <bdi>{num(Number(data.stats[key] ?? 0))}</bdi>
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}

function AccountsTab() {
  const { t, date } = useT();
  const toast = useToast();
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [target, setTarget] = useState<Account | null>(null);
  const [confirmEmail, setConfirmEmail] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const load = useCallback(async (offset: number) => {
    setFailed(false);
    const res = await api<{ accounts: Account[]; hasMore: boolean }>(`/api/admin/accounts?offset=${offset}&limit=100`);
    if (!res.ok) return setFailed(true);
    setAccounts((prev) => (offset === 0 || !prev ? res.data.accounts : [...prev, ...res.data.accounts]));
    setHasMore(res.data.hasMore);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- تحميل أولي من السيرفر
    void load(0);
  }, [load]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!accounts || q === "") return accounts ?? [];
    const digits = q.replace(/\D/g, "").replace(/^0/, "");
    return accounts.filter((a) => (a.fullName ?? "").toLowerCase().includes(q) || (a.email ?? "").toLowerCase().includes(q) || (digits.length >= 3 && (a.phone ?? "").includes(digits)));
  }, [accounts, query]);

  const fmt = (iso: string | null) => (iso ? date(new Date(iso), { dateStyle: "medium" }) : t("admin.accounts.never"));

  const setDisabled = async (a: Account, disabled: boolean) => {
    if (busyId) return;
    setBusyId(a.id);
    const res = await api<{ disabled: boolean; authUpdated: boolean }>(`/api/admin/accounts/${a.id}`, { body: { disabled } });
    setBusyId(null);
    if (!res.ok) return toast.show({ message: apiMessage(t, res), tone: "danger" });
    setAccounts((prev) => (prev ?? []).map((x) => (x.id === a.id ? { ...x, disabledAt: disabled ? new Date().toISOString() : null } : x)));
    toast.show({
      message: disabled ? (res.data.authUpdated ? t("admin.accounts.disabled.done") : t("admin.accounts.disabled.partial")) : t("admin.accounts.enabled.done"),
      tone: disabled && !res.data.authUpdated ? "danger" : "success",
    });
  };

  const remove = async () => {
    if (!target || busyId) return;
    setBusyId(target.id);
    setDeleteError(null);
    const res = await api(`/api/admin/accounts/${target.id}`, { method: "DELETE", body: { confirmEmail } });
    setBusyId(null);
    if (!res.ok) return setDeleteError(res.fields.confirmEmail ? (fieldMessage(t, res.fields.confirmEmail) ?? null) : apiMessage(t, res));
    setAccounts((prev) => (prev ?? []).filter((x) => x.id !== target.id));
    setTarget(null);
    setConfirmEmail("");
    toast.show({ message: t("admin.accounts.delete.done"), tone: "success" });
  };

  if (failed && !accounts) return <Failed retry={() => void load(0)} />;
  if (!accounts) return <Loading />;
  return (
    <div className="flex flex-col gap-4">
      <Input label={t("admin.accounts.search")} hideLabel placeholder={t("admin.accounts.search")} type="search" value={query} onChange={(e) => setQuery(e.target.value)} trailing={<Search className="me-3 size-5 text-subtle" aria-hidden="true" />} />
      {shown.length === 0 ? (
        <p className="text-muted">{t("admin.accounts.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="admin-accounts">
          {shown.map((a) => (
            <li key={a.id} className="rounded-lg border border-border bg-surface p-4">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-display font-bold">{a.fullName ?? t("admin.accounts.noName")}</p>
                {a.role === "owner" && <Tag tone="accent">{t("admin.accounts.ownerTag")}</Tag>}
                {a.disabledAt && <Tag tone="danger">{t("admin.accounts.disabledTag")}</Tag>}
                {!a.emailConfirmed && <Tag tone="neutral">{t("admin.accounts.unconfirmed")}</Tag>}
              </div>
              <p className="mt-1 break-all text-sm text-muted">
                <bdi dir="ltr">{a.email}</bdi>
                {a.phone && (
                  <>
                    {" · "}
                    <bdi dir="ltr">{formatSaudiPhone(a.phone)}</bdi>
                  </>
                )}
              </p>
              <p className="text-sm text-muted">
                {t("admin.accounts.created")}: <bdi>{fmt(a.createdAt)}</bdi> · {t("admin.accounts.lastSeen")}: <bdi>{fmt(a.lastSeenAt)}</bdi>
              </p>
              {a.role !== "owner" && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button variant="secondary" size="md" loading={busyId === a.id} onClick={() => void setDisabled(a, !a.disabledAt)}>
                    {a.disabledAt ? t("admin.accounts.enable") : t("admin.accounts.disable")}
                  </Button>
                  <Button
                    variant="ghost"
                    size="md"
                    className="text-danger"
                    onClick={() => {
                      setTarget(a);
                      setConfirmEmail("");
                      setDeleteError(null);
                    }}
                  >
                    {t("admin.accounts.delete")}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {hasMore && (
        <Button variant="secondary" size="lg" onClick={() => void load(accounts.length)}>
          {t("admin.accounts.more")}
        </Button>
      )}
      <Dialog
        open={target !== null}
        onClose={() => (busyId ? undefined : setTarget(null))}
        alert
        title={t("admin.accounts.delete.title")}
        description={target ? t("admin.accounts.delete.body", { email: target.email ?? "" }) : undefined}
        actions={
          <>
            <Button variant="secondary" size="lg" onClick={() => (busyId ? undefined : setTarget(null))}>
              {t("admin.cancel")}
            </Button>
            <Button variant="danger" size="lg" loading={busyId !== null} onClick={() => void remove()}>
              {t("admin.accounts.delete")}
            </Button>
          </>
        }
      >
        <Input label={t("account.delete.confirmEmail")} type="email" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={254} value={confirmEmail} onChange={(e) => setConfirmEmail(e.target.value)} error={deleteError ?? undefined} />
      </Dialog>
    </div>
  );
}

function ExercisesTab() {
  const { t } = useT();
  const toast = useToast();
  const { data, failed, reload } = useLoad<{ overrides: Override[] }>("/api/admin/exercises");
  const [exerciseId, setExerciseId] = useState("");
  const [nameAr, setNameAr] = useState("");
  const [instructionsAr, setInstructionsAr] = useState("");
  const [youtube, setYoutube] = useState("");
  const [hidden, setHidden] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const edit = (o: Override) => {
    setExerciseId(o.exerciseId);
    setNameAr(o.data.nameAr ?? "");
    setInstructionsAr(o.data.instructionsAr ?? "");
    setYoutube(o.data.youtubeId ?? "");
    setHidden(o.data.hidden === true);
    setErrors({});
    setFormError(null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFormError(null);
    const res = await api("/api/admin/exercises", {
      method: "PUT",
      body: { exerciseId: exerciseId.trim(), hidden, ...(nameAr.trim() ? { nameAr } : {}), ...(instructionsAr.trim() ? { instructionsAr } : {}), ...(youtube.trim() ? { youtube } : {}) },
    });
    setBusy(false);
    if (!res.ok) {
      setErrors(res.fields);
      return setFormError(apiMessage(t, res));
    }
    setErrors({});
    toast.show({ message: t("admin.exercises.saved"), tone: "success" });
    reload();
  };

  const remove = async (id: string) => {
    const res = await api("/api/admin/exercises", { method: "DELETE", body: { exerciseId: id } });
    if (!res.ok) return toast.show({ message: apiMessage(t, res), tone: "danger" });
    toast.show({ message: t("admin.exercises.removed"), tone: "success" });
    reload();
  };

  return (
    <div className="flex flex-col gap-6">
      <p className="text-muted">{t("admin.exercises.intro")}</p>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Input label={t("admin.exercises.id")} dir="ltr" autoCapitalize="none" spellCheck={false} maxLength={120} required value={exerciseId} onChange={(e) => setExerciseId(e.target.value)} hint={t("admin.exercises.id.hint")} error={fieldMessage(t, errors.exerciseId)} />
        <Input label={t("admin.exercises.nameAr")} maxLength={120} value={nameAr} onChange={(e) => setNameAr(e.target.value)} error={fieldMessage(t, errors.nameAr)} />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="admin-instructions" className="text-sm font-medium">
            {t("admin.exercises.instructionsAr")}
          </label>
          <textarea
            id="admin-instructions"
            rows={4}
            maxLength={4000}
            value={instructionsAr}
            onChange={(e) => setInstructionsAr(e.target.value)}
            className="rounded-md border border-border-strong bg-surface px-4 py-3 text-base text-fg outline-none transition-ui hover:border-fg focus-visible:outline-[0.1875rem] focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid"
          />
        </div>
        <Input label={t("admin.exercises.youtube")} dir="ltr" inputMode="url" autoCapitalize="none" spellCheck={false} maxLength={200} value={youtube} onChange={(e) => setYoutube(e.target.value)} error={fieldMessage(t, errors.youtube)} />
        <Toggle label={t("admin.exercises.hidden")} checked={hidden} onChange={setHidden} />
        {formError && (
          <p role="alert" className="text-sm font-medium text-danger">
            {formError}
          </p>
        )}
        <Button type="submit" size="lg" loading={busy} className="self-start">
          {t("admin.exercises.save")}
        </Button>
      </form>
      <section aria-labelledby="admin-overrides">
        <h2 id="admin-overrides" className="font-display text-lg font-bold">
          {t("admin.exercises.list")}
        </h2>
        {failed ? (
          <Failed retry={reload} />
        ) : !data ? (
          <Loading />
        ) : data.overrides.length === 0 ? (
          <p className="mt-2 text-muted">{t("admin.exercises.empty")}</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {data.overrides.map((o) => (
              <li key={o.exerciseId} className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface p-3">
                <bdi dir="ltr" className="min-w-0 flex-1 break-all font-medium">
                  {o.exerciseId}
                </bdi>
                {o.data.hidden && <Tag tone="danger">{t("admin.exercises.tag.hidden")}</Tag>}
                {(o.data.nameAr || o.data.instructionsAr) && <Tag tone="neutral">{t("admin.exercises.tag.text")}</Tag>}
                {o.data.youtubeId && <Tag tone="neutral">{t("admin.exercises.tag.video")}</Tag>}
                <Button variant="secondary" size="md" onClick={() => edit(o)}>
                  {t("admin.exercises.save")}
                </Button>
                <Button variant="ghost" size="md" className="text-danger" onClick={() => void remove(o.exerciseId)}>
                  {t("admin.exercises.remove")}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function SharesTab() {
  const { t, date } = useT();
  const { data, failed, reload } = useLoad<{ shares: Share[] }>("/api/admin/photo-shares");
  const [open, setOpen] = useState<{ url: string; name: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const show = async (share: Share) => {
    if (busy) return;
    setBusy(share.id);
    setError(null);
    const res = await api<{ url: string }>(`/api/admin/photo-shares/${share.id}`, { method: "POST", body: {} });
    setBusy(null);
    if (!res.ok) {
      setError(t("admin.shares.gone"));
      return reload();
    }
    setOpen({ url: res.data.url, name: share.fullName ?? t("admin.accounts.noName") });
  };

  if (failed) return <Failed retry={reload} />;
  if (!data) return <Loading />;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted">{t("admin.shares.intro")}</p>
      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
      {data.shares.length === 0 ? (
        <p className="text-muted">{t("admin.shares.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {data.shares.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface p-4">
              <div>
                <p className="font-display font-bold">{s.fullName ?? t("admin.accounts.noName")}</p>
                <p className="text-sm text-muted">{t("admin.shares.until", { time: date(new Date(s.expiresAt), { dateStyle: "medium", timeStyle: "short" }) })}</p>
              </div>
              <Button variant="secondary" size="md" loading={busy === s.id} onClick={() => void show(s)}>
                {t("admin.shares.open")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Dialog
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open?.name ?? ""}
        actions={
          <Button variant="secondary" size="lg" onClick={() => setOpen(null)}>
            {t("admin.shares.close")}
          </Button>
        }
      >
        {/* رابط موقَّع مؤقت من المخزن الخاص؛ لا يُحفظ ولا يُخزَّن محليًا. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {open && <img src={open.url} alt={t("admin.shares.alt", { name: open.name })} referrerPolicy="no-referrer" className="max-h-[60dvh] w-full rounded-md object-contain" />}
      </Dialog>
    </div>
  );
}

const AUDIT_KEYS = new Set(["account.disable", "account.enable", "account.delete", "account.self_delete", "settings.update"]);

function AuditTab() {
  const { t, date } = useT();
  const { data, failed, reload } = useLoad<{ events: AuditEvent[] }>("/api/admin/audit");
  if (failed) return <Failed retry={reload} />;
  if (!data) return <Loading />;
  if (data.events.length === 0) return <p className="text-muted">{t("admin.audit.empty")}</p>;
  const label = (action: string) =>
    AUDIT_KEYS.has(action) ? t(`admin.audit.action.${action}` as MessageKey) : action.startsWith("exercise.") ? t("admin.audit.action.exercise") : t("admin.audit.action.other");
  return (
    <ul className="flex flex-col divide-y divide-border">
      {data.events.map((e) => (
        <li key={e.id} className="flex items-center justify-between gap-3 py-3">
          <span className="font-medium">{label(e.action)}</span>
          <bdi className="text-sm text-muted">{date(new Date(e.at), { dateStyle: "medium", timeStyle: "short" })}</bdi>
        </li>
      ))}
    </ul>
  );
}

export function AdminScreen() {
  const { t } = useT();
  return (
    <div className="max-w-3xl" data-testid="admin-screen">
      <PageHeader title={t("admin.title")}>
        <p className="mt-2 text-sm text-muted">{t("admin.privacyNote")}</p>
      </PageHeader>
      <Tabs
        label={t("admin.tabs")}
        items={[
          { id: "overview", label: t("admin.tab.overview"), content: <OverviewTab /> },
          { id: "accounts", label: t("admin.tab.accounts"), content: <AccountsTab /> },
          { id: "exercises", label: t("admin.tab.exercises"), content: <ExercisesTab /> },
          { id: "shares", label: t("admin.tab.shares"), content: <SharesTab /> },
          { id: "audit", label: t("admin.tab.audit"), content: <AuditTab /> },
        ]}
      />
    </div>
  );
}
