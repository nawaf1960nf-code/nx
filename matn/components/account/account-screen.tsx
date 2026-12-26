"use client";

import Link from "next/link";
import { Download, LogOut, ShieldCheck, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { PasswordField } from "@/components/auth/password-field";
import { useQueryParam } from "@/components/auth/use-query";
import { PageHeader } from "@/components/shell/page-header";
import { Button, ButtonLink, Dialog, Input, SegmentedControl, Skeleton, useToast } from "@/components/ui";
import { api, apiMessage, fieldMessage, hardNavigate } from "@/lib/auth/client";
import { formatSaudiPhone } from "@/lib/auth/phone";
import { fieldErrors, profileUpdateSchema } from "@/lib/auth/schemas";
import { getDb, getRepo } from "@/lib/db";
import { useSyncStatus } from "@/lib/db/hooks";
import type { Sex } from "@/lib/domain/types";
import { useT } from "@/lib/i18n/react";
import { useAccount } from "@/lib/session/account";
import { wipeLocalAccountData } from "@/lib/session/local-wipe";
import { PhotoShare } from "./photo-share";
import { VaultSection } from "./vault-section";

interface Me {
  user: { id: string; email: string | null; emailConfirmed: boolean; hasPassword: boolean; createdAt: string };
  profile: { fullName: string | null; phone: string | null; birthDate: string | null; sex: Sex | null } | null;
  isOwner: boolean;
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-title`} className="border-t border-border py-6" data-section={id}>
      <h2 id={`${id}-title`} className="font-display text-lg font-bold">
        {title}
      </h2>
      <div className="mt-3 flex flex-col gap-3">{children}</div>
    </section>
  );
}

function download(name: string, data: unknown): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function AccountScreen() {
  const { t } = useT();
  const toast = useToast();
  const notice = useQueryParam("notice");
  const [me, setMe] = useState<Me | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  const load = useCallback(async () => {
    setState("loading");
    const res = await api<Me>("/api/account/me");
    if (res.ok) {
      setMe(res.data);
      setState("ready");
    } else if (res.error === "unauthenticated") {
      hardNavigate("/login?next=/account");
    } else {
      setState("failed");
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- تحميل أولي من السيرفر
    void load();
  }, [load]);

  useEffect(() => {
    if (notice === "password") toast.show({ message: t("auth.reset.update.done"), tone: "success" });
    // مرة عند الوصول فقط
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notice]);

  return (
    <div className="max-w-2xl" data-testid="account-screen">
      <PageHeader title={t("account.title")}>
        {me?.user.email && (
          <p className="mt-2 break-all text-muted">{t("account.signedInAs", { email: me.user.email })}</p>
        )}
      </PageHeader>

      {state === "loading" && (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label={t("account.loading")}>
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      )}
      {state === "failed" && (
        <div className="flex flex-col items-start gap-3">
          <p role="alert" className="font-medium text-danger">
            {t("account.loadFailed")}
          </p>
          <Button variant="secondary" size="lg" onClick={() => void load()}>
            {t("account.retry")}
          </Button>
        </div>
      )}
      {state === "ready" && me && (
        <>
          <ProfileSection me={me} onSaved={(profile) => setMe({ ...me, profile })} />
          <Section id="plan" title={t("account.plan.title")}>
            <p className="text-muted">{t("account.plan.free")}</p>
          </Section>
          <VaultSection />
          <GuestKeptSection />
          <ExportSection userId={me.user.id} />
          <Section id="password" title={t("account.password.title")}>
            {me.user.hasPassword ? (
              <ButtonLink href="/reset/update" variant="secondary" size="lg" className="self-start">
                {t("account.password.change")}
              </ButtonLink>
            ) : (
              <p className="text-muted">{t("account.password.google")}</p>
            )}
          </Section>
          <Section id="share" title={t("account.share.title")}>
            <PhotoShare />
          </Section>
          <SessionsSection userId={me.user.id} />
          {me.isOwner && (
            <Section id="admin" title={t("account.admin.open")}>
              <ButtonLink href="/admin" variant="secondary" size="lg" iconStart={<ShieldCheck />} className="self-start" data-testid="open-admin">
                {t("account.admin.open")}
              </ButtonLink>
            </Section>
          )}
          <DeleteSection me={me} />
          <p className="border-t border-border pt-5">
            <Link href="/privacy" className="inline-flex min-h-touch items-center font-medium underline underline-offset-4">
              {t("account.settings.privacy")}
            </Link>
          </p>
        </>
      )}
    </div>
  );
}

function ProfileSection({ me, onSaved }: { me: Me; onSaved: (profile: NonNullable<Me["profile"]>) => void }) {
  const { t } = useT();
  const toast = useToast();
  const [fullName, setFullName] = useState(me.profile?.fullName ?? "");
  const [phone, setPhone] = useState(me.profile?.phone ? formatSaudiPhone(me.profile.phone) : "");
  const [birthDate, setBirthDate] = useState(me.profile?.birthDate ?? "");
  const [sex, setSex] = useState<Sex | null>(me.profile?.sex ?? null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const incomplete = !me.profile?.phone || !me.profile?.birthDate;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setFormError(null);
    const draft = {
      ...(fullName.trim() !== "" ? { fullName } : {}),
      ...(phone.trim() !== "" ? { phone } : {}),
      ...(birthDate !== "" ? { birthDate } : {}),
      ...(sex ? { sex } : {}),
    };
    const parsed = profileUpdateSchema.safeParse(draft);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    setBusy(true);
    const res = await api<{ profile: NonNullable<Me["profile"]> }>("/api/account/profile", { method: "PATCH", body: draft });
    setBusy(false);
    if (!res.ok) {
      setErrors(res.fields);
      return setFormError(apiMessage(t, res));
    }
    onSaved(res.data.profile);
    toast.show({ message: t("account.profile.saved"), tone: "success" });
  };

  return (
    <Section id="profile" title={t("account.profile.title")}>
      {incomplete && <p className="rounded-md border border-border-strong bg-surface px-4 py-3 text-sm font-medium">{t("account.profile.incomplete")}</p>}
      <form onSubmit={submit} noValidate className="flex flex-col gap-4" data-testid="profile-form">
        <Input label={t("auth.field.email")} type="email" value={me.user.email ?? ""} disabled readOnly hint={t("account.profile.email.hint")} />
        <Input label={t("auth.field.name")} name="name" autoComplete="name" maxLength={80} value={fullName} onChange={(e) => setFullName(e.target.value)} error={fieldMessage(t, errors.fullName)} />
        <Input
          label={t("auth.field.phone")}
          name="tel"
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          maxLength={40}
          placeholder="05XXXXXXXX"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          error={fieldMessage(t, errors.phone)}
        />
        <Input label={t("auth.field.birth")} name="bday" type="date" dir="ltr" autoComplete="bday" min="1900-01-01" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} error={fieldMessage(t, errors.birthDate)} />
        <SegmentedControl<Sex>
          label={t("settings.figure")}
          value={sex}
          onChange={setSex}
          className="max-w-xs"
          options={[
            { value: "male", label: t("settings.figure.male") },
            { value: "female", label: t("settings.figure.female") },
          ]}
        />
        {formError && (
          <p role="alert" className="text-sm font-medium text-danger">
            {formError}
          </p>
        )}
        <Button type="submit" size="lg" loading={busy} className="self-start">
          {t("account.profile.save")}
        </Button>
      </form>
    </Section>
  );
}

/** من اختار «أبقها على الجهاز فقط» يقدر ينقلها لاحقًا من هنا (بتأكيد صريح). */
function GuestKeptSection() {
  const { t } = useT();
  const toast = useToast();
  const account = useAccount();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  if (account.guestKept <= 0) return null;

  const move = async () => {
    setConfirm(false);
    setBusy(true);
    try {
      const moved = await account.resolveGuest("move");
      toast.show({ message: t("account.guest.moved", { n: moved }), tone: "success" });
    } catch {
      toast.show({ message: t("account.guest.failed"), tone: "danger" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section id="guest-data" title={t("account.guest.section.title")}>
      <p className="text-muted">{t("account.guest.section.body", { n: account.guestKept })}</p>
      <Button variant="secondary" size="lg" loading={busy} onClick={() => setConfirm(true)} className="self-start" data-testid="guest-move-later">
        {t("account.guest.section.action")}
      </Button>
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={t("account.guest.move")}
        description={t("account.guest.moveHint")}
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              {t("account.delete.cancel")}
            </Button>
            <Button className="py-2 leading-snug" onClick={() => void move()} data-testid="guest-move-later-confirm">
              {t("account.guest.move")}
            </Button>
          </>
        }
      >
        <p>
          {t("account.guest.account")} <bdi className="break-all font-medium">{account.email ?? ""}</bdi>
        </p>
      </Dialog>
    </Section>
  );
}

function ExportSection({ userId }: { userId: string }) {
  const { t } = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const run = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const [device, server] = await Promise.all([getRepo().exportData(userId), api<{ export: unknown }>("/api/account/export")]);
      const stamp = new Date().toISOString().slice(0, 10);
      download(`matn-data-${stamp}.json`, {
        format: "matn-full-export",
        version: 1,
        exportedAt: new Date().toISOString(),
        device,
        server: server.ok ? server.data.export : null,
      });
      toast.show({ message: server.ok ? t("account.export.done") : t("account.export.partial"), tone: server.ok ? "success" : "danger" });
    } catch {
      toast.show({ message: t("account.export.failed"), tone: "danger" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section id="export" title={t("account.export.title")}>
      <p className="text-muted">{t("account.export.body")}</p>
      <Button variant="secondary" size="lg" iconStart={<Download />} loading={busy} onClick={run} className="self-start" data-testid="export-data">
        {t("account.export.action")}
      </Button>
    </Section>
  );
}

function SessionsSection({ userId }: { userId: string }) {
  const { t } = useT();
  const account = useAccount();
  const status = useSyncStatus(userId);
  const [busy, setBusy] = useState<"local" | "global" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const logout = async (scope: "local" | "global") => {
    if (busy) return;
    setBusy(scope);
    setError(null);
    const res = await api<{ revoked: boolean }>("/api/auth/logout", { body: { scope } });
    if (!res.ok) {
      setBusy(null);
      return setError(apiMessage(t, res));
    }
    await account.markSignedOut();
    if (scope === "global" && !res.data.revoked) {
      setBusy(null);
      setError(t("account.sessions.logoutAll.partial"));
      setTimeout(() => hardNavigate("/login?notice=out"), 3_000);
      return;
    }
    hardNavigate("/login?notice=out");
  };

  return (
    <Section id="sessions" title={t("account.sessions.title")}>
      <p className="text-muted">{t("account.sessions.body")}</p>
      {status && status.pending > 0 && (
        <p role="status" className="rounded-md border border-border-strong bg-surface px-4 py-3 text-sm font-medium" data-testid="logout-pending">
          {t("account.sessions.pending", { n: status.pending })}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" size="lg" iconStart={<LogOut />} loading={busy === "local"} onClick={() => void logout("local")} data-testid="logout">
          {t("account.sessions.logout")}
        </Button>
        <Button variant="ghost" size="lg" loading={busy === "global"} onClick={() => void logout("global")}>
          {t("account.sessions.logoutAll")}
        </Button>
      </div>
    </Section>
  );
}

function DeleteSection({ me }: { me: Me }) {
  const { t } = useT();
  const account = useAccount();
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [confirmEmail, setConfirmEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const close = () => {
    if (busy) return;
    setStep(0);
    setConfirmEmail("");
    setPassword("");
    setErrors({});
    setFormError(null);
  };

  const run = async () => {
    if (busy) return;
    setBusy(true);
    setFormError(null);
    const res = await api("/api/account/delete", { body: { confirmEmail, ...(me.user.hasPassword ? { password } : {}) } });
    if (!res.ok) {
      setBusy(false);
      setErrors(res.fields);
      return setFormError(apiMessage(t, res));
    }
    // السيرفر أكد الحذف: الآن فقط تُمسح نسخة هذا الجهاز.
    await account.markSignedOut();
    try {
      await wipeLocalAccountData(getDb(), me.user.id);
      hardNavigate("/login?notice=deleted");
    } catch {
      setBusy(false);
      setFormError(t("account.delete.localFailed"));
    }
  };

  return (
    <Section id="delete" title={t("account.delete.title")}>
      <p className="text-muted">{t("account.delete.body")}</p>
      {me.isOwner ? (
        <p className="text-sm font-medium">{t("account.delete.owner")}</p>
      ) : (
        <Button variant="danger" size="lg" iconStart={<Trash2 />} onClick={() => setStep(1)} className="self-start" data-testid="delete-account">
          {t("account.delete.start")}
        </Button>
      )}
      <Dialog
        open={step === 1}
        onClose={close}
        alert
        title={t("account.delete.step1.title")}
        description={t("account.delete.step1.body")}
        actions={
          <>
            <Button variant="secondary" size="lg" onClick={close}>
              {t("account.delete.cancel")}
            </Button>
            <Button variant="danger" size="lg" onClick={() => setStep(2)}>
              {t("account.delete.step1.continue")}
            </Button>
          </>
        }
      />
      <Dialog
        open={step === 2}
        onClose={close}
        alert
        title={t("account.delete.step2.title")}
        description={t("account.delete.step2.body")}
        actions={
          <>
            <Button variant="secondary" size="lg" onClick={close}>
              {t("account.delete.cancel")}
            </Button>
            <Button variant="danger" size="lg" loading={busy} onClick={() => void run()} data-testid="delete-final">
              {t("account.delete.final")}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Input
            label={t("account.delete.confirmEmail")}
            type="email"
            inputMode="email"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={254}
            value={confirmEmail}
            onChange={(e) => setConfirmEmail(e.target.value)}
            error={fieldMessage(t, errors.confirmEmail)}
          />
          {me.user.hasPassword && <PasswordField label={t("auth.field.password")} name="current-password" value={password} onChange={setPassword} autoComplete="current-password" error={fieldMessage(t, errors.password)} />}
          {formError && (
            <p role="alert" className="text-sm font-medium text-danger">
              {formError}
            </p>
          )}
        </div>
      </Dialog>
    </Section>
  );
}
