import type { Metadata } from "next";
import { LibraryScreen } from "@/components/library/library-screen";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("library.title") };

export default function LibraryPage() {
  return <LibraryScreen />;
}
