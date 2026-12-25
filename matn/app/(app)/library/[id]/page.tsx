import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Metadata } from "next";
import { Suspense } from "react";
import { ExerciseDetailScreen } from "@/components/library/exercise-detail";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("library.title") };

/**
 * كل المعرّفات تُبنى صفحات ثابتة كاملة: صفحة بلا generateStaticParams تبقى «هيكلًا جزئيًا» يطلب بياناته
 * من السيرفر عند كل فتح، فلا تعمل بدون نت. "_" هو الهيكل العام الذي يخدمه الـ Service Worker لتمرين لم يُفتح.
 */
export async function generateStaticParams(): Promise<{ id: string }[]> {
  const raw = await readFile(path.join(process.cwd(), "data/exercises/index.json"), "utf8");
  const index = JSON.parse(raw) as { id: string }[];
  return [{ id: "_" }, ...index.map((exercise) => ({ id: exercise.id }))];
}

/**
 * صفحة التمرين: هيكل ثابت بلا قراءة params على السيرفر، والشاشة (عميل) تقرأ المعرّف من العنوان
 * وتحمّل بياناتها من حزم المكتبة. بهذا يعمل الرابط العميق عند إعادة التحميل، وبدون نت يخدم
 * الـ Service Worker نفس الهيكل لأي تمرين. Suspense لأن usePathname يعلّق في المسار الديناميكي وقت البناء.
 */
export default function ExercisePage() {
  return (
    <Suspense fallback={null}>
      <ExerciseDetailScreen />
    </Suspense>
  );
}
