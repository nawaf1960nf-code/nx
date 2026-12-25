"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Logo, Tag, ThemeToggle } from "@/components/ui";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/react";

const PAGES: ReadonlyArray<{ href: string; title: MessageKey; desc: MessageKey; chosen?: boolean }> = [
  { href: "/lab/home-a", title: "lab.homeA", desc: "lab.homeA.desc" },
  { href: "/lab/home-b", title: "lab.homeB", desc: "lab.homeB.desc", chosen: true },
  { href: "/lab/home-c", title: "lab.homeC", desc: "lab.homeC.desc" },
  { href: "/lab/ui", title: "lab.ui", desc: "lab.ui.desc" },
];

/** فهرس صفحات المعمل. */
export function LabIndex() {
  const { t, dir } = useT();
  const Chevron = dir === "rtl" ? ChevronLeft : ChevronRight;
  return (
    <main id="main" tabIndex={-1} className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6 px-4 pt-[calc(var(--safe-top)+1.5rem)] pb-[calc(var(--safe-bottom)+2rem)] outline-none sm:px-6">
      <Logo size="lg" />
      <div>
        <h1 className="text-3xl font-extrabold">{t("home.lab.title")}</h1>
        <p className="mt-1 text-muted">{t("home.lab.body")}</p>
      </div>
      <ul className="divide-y divide-border border-y border-border">
        {PAGES.map((page) => (
          <li key={page.href}>
            <Link href={page.href} className="flex min-h-touch-xl items-center gap-3 rounded-md py-3 transition-ui hover:bg-sunken">
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2 font-display text-lg font-bold">
                  {t(page.title)}
                  {page.chosen && <Tag tone="accent">{t("lab.chosen")}</Tag>}
                </span>
                <span className="block text-sm text-muted">{t(page.desc)}</span>
              </span>
              <Chevron className="size-6 shrink-0 text-muted" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
      <ThemeToggle className="max-w-sm" />
    </main>
  );
}
