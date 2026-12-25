"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { BODY_MODEL_ATTRIBUTION } from "@/components/body/attribution";
import { Ltr, useT } from "@/lib/i18n/react";
import { PageHeader } from "./page-header";

/** المكتبات التي تُشحن مع الموقع ورخصها (من docs/LICENSES.md وملفات الرخص في node_modules). */
const LIBRARIES: readonly { name: string; license: string }[] = [
  { name: "Next.js", license: "MIT" },
  { name: "React", license: "MIT" },
  { name: "Tailwind CSS", license: "MIT" },
  { name: "three.js", license: "MIT" },
  { name: "React Three Fiber", license: "MIT" },
  { name: "drei", license: "MIT" },
  { name: "Dexie.js", license: "Apache-2.0" },
  { name: "Lucide", license: "ISC" },
  { name: "Zod", license: "MIT" },
  { name: "Supabase JS", license: "MIT" },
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

function External({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" className="inline-flex min-h-touch items-center break-all font-medium text-fg underline underline-offset-4">
      {children}
    </a>
  );
}

export interface CreditsStats {
  fromSource: number;
  added: number;
  reviewed: number;
}

export function CreditsScreen({ stats }: { stats: CreditsStats }) {
  const { t, locale, dir } = useT();
  const Back = dir === "rtl" ? ChevronRight : ChevronLeft;
  return (
    <div className="max-w-2xl" data-testid="credits-screen">
      <Link href="/settings" className="-ms-2 inline-flex min-h-touch items-center gap-1 rounded-md px-2 font-medium text-muted transition-ui hover:bg-sunken hover:text-fg">
        <Back className="size-5" aria-hidden="true" />
        {t("nav.settings")}
      </Link>
      <PageHeader title={t("credits.title")}>
        <p className="mt-2 text-muted">{t("credits.intro")}</p>
      </PageHeader>

      <Block id="body" title={t("credits.body.title")}>
        <p className="rounded-xl bg-sunken p-4 text-fg" data-testid="credits-bodyparts3d">
          <Ltr>{BODY_MODEL_ATTRIBUTION.text}</Ltr>
        </p>
        <p>{BODY_MODEL_ATTRIBUTION.changes[locale]}</p>
        <p>{t("credits.body.shareAlike")}</p>
        <p>{t("credits.body.female")}</p>
        <ul className="flex flex-col">
          <li>
            <External href={BODY_MODEL_ATTRIBUTION.sourceUrl}>{t("credits.body.source")}</External>
          </li>
          <li>
            <External href={BODY_MODEL_ATTRIBUTION.licenseUrl}>{t("credits.body.license")}</External>
          </li>
          <li>
            <External href="/models/LICENSE.txt">{t("credits.body.download")}</External>
          </li>
        </ul>
      </Block>

      <Block id="exercises" title={t("credits.exercises.title")}>
        <p>{t("credits.exercises.data", { source: stats.fromSource, added: stats.added })}</p>
        <p>{t("credits.exercises.review", { reviewed: stats.reviewed })}</p>
        <External href="https://github.com/yuhonas/free-exercise-db">
          <Ltr>github.com/yuhonas/free-exercise-db</Ltr>
        </External>
      </Block>

      <Block id="images" title={t("credits.images.title")}>
        <p className="flex items-start gap-2 rounded-xl bg-accent-soft p-4 font-bold text-fg" data-testid="credits-images-status">
          <TriangleAlert className="mt-0.5 size-5 shrink-0 text-accent-ink" aria-hidden="true" />
          {t("credits.images.status")}
        </p>
        <p>{t("credits.images.body")}</p>
        <p>{t("credits.images.owner")}</p>
        <p>{t("credits.videos")}</p>
      </Block>

      <Block id="fonts" title={t("credits.fonts.title")}>
        <p>{t("credits.fonts.body")}</p>
      </Block>

      <Block id="libs" title={t("credits.libs.title")}>
        <ul className="divide-y divide-border">
          {LIBRARIES.map((lib) => (
            <li key={lib.name} className="flex items-center justify-between gap-3 py-2.5">
              <Ltr className="font-medium text-fg">{lib.name}</Ltr>
              <span className="text-sm">
                <span className="sr-only">{t("credits.libs.license")}: </span>
                <Ltr>{lib.license}</Ltr>
              </span>
            </li>
          ))}
        </ul>
      </Block>

      <Block id="own" title={t("credits.own.title")}>
        <p>{t("credits.own.body")}</p>
      </Block>
    </div>
  );
}
