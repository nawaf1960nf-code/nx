import type { Metadata } from "next";
import { Suspense } from "react";
import { SessionDetail } from "@/components/history/session-detail";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("history.session.title") };

export default function HistorySessionPage() {
  return (
    <Suspense fallback={null}>
      <SessionDetail />
    </Suspense>
  );
}
