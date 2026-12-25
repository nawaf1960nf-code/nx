import type { Metadata } from "next";
import { CalendarScreen } from "@/components/calendar/calendar-screen";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("calendar.title") };

export default function CalendarPage() {
  return <CalendarScreen />;
}
