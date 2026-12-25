import type { Metadata } from "next";
import { Suspense } from "react";
import { SummaryScreen } from "@/components/workout/summary-screen";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("summary.title") };

export default function WorkoutSummaryPage() {
  return (
    <main id="main" className="mx-auto w-full max-w-6xl px-4 pb-10 pt-safe lg:px-8">
      <div className="pt-6 lg:pt-10">
        <Suspense fallback={null}>
          <SummaryScreen />
        </Suspense>
      </div>
    </main>
  );
}
