"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/ui";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/react";

const SECTIONS: readonly { id: string; title: MessageKey; body: readonly MessageKey[] }[] = [
  { id: "local", title: "privacy.local.title", body: ["privacy.local.body"] },
  { id: "account", title: "privacy.account.title", body: ["privacy.account.identity", "privacy.account.sync", "privacy.account.technical"] },
  { id: "where", title: "privacy.where.title", body: ["privacy.where.body"] },
  { id: "who", title: "privacy.who.title", body: ["privacy.who.you", "privacy.who.owner", "privacy.who.honest"] },
  { id: "share", title: "privacy.share.title", body: ["privacy.share.body"] },
  { id: "people", title: "partner.privacy.title", body: ["partner.privacy.partner", "partner.privacy.trainer", "partner.privacy.device"] },
  { id: "not", title: "privacy.not.title", body: ["privacy.not.body"] },
  { id: "rights", title: "privacy.rights.title", body: ["privacy.rights.body"] },
  { id: "retention", title: "privacy.retention.title", body: ["privacy.retention.body"] },
  { id: "minors", title: "privacy.minors.title", body: ["privacy.minors.body"] },
  { id: "limits", title: "privacy.limits.title", body: ["privacy.limits.body"] },
];

function Block({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-20 border-t border-border py-6">
      <h2 id={`${id}-title`} className="mb-2 font-display text-xl font-bold">
        {title}
      </h2>
      <div className="flex flex-col gap-3 text-muted">{children}</div>
    </section>
  );
}

/** سياسة الخصوصية: وصف لما يفعله التطبيق فعلًا. أي ميزة جديدة تلمس البيانات تحدّث lib/i18n/messages/privacy.ts. */
export function PrivacyScreen() {
  const { t } = useT();
  return (
    <main id="main" className="mx-auto w-full max-w-2xl px-5 pb-16 pt-[max(1.5rem,env(safe-area-inset-top))]" data-testid="privacy-screen">
      <Link href="/" aria-label={t("auth.backHome")} className="-ms-1 mb-8 inline-flex min-h-touch items-center rounded-md px-1">
        <Logo />
      </Link>
      <h1 className="pb-[0.12em] font-display text-3xl font-extrabold">{t("privacy.title")}</h1>
      <p className="mt-1 text-sm text-subtle">{t("privacy.updated")}</p>
      <p className="mb-6 mt-4 text-muted">{t("privacy.intro")}</p>
      {SECTIONS.map((s) => (
        <Block key={s.id} id={s.id} title={t(s.title)}>
          {s.body.map((key) => (
            <p key={key}>{t(key)}</p>
          ))}
        </Block>
      ))}
      <p className="border-t border-border pt-5">
        <Link href="/" className="inline-flex min-h-touch items-center font-medium underline underline-offset-4">
          {t("privacy.back")}
        </Link>
      </p>
    </main>
  );
}
