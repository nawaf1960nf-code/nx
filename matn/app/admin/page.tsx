import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminScreen } from "@/components/admin/admin-screen";
import { accountsConfigured } from "@/lib/env/public";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("admin.title"), robots: { index: false, follow: false } };

/**
 * لوحة المالك. الصفحة هيكل بلا بيانات: proxy.ts يتحقق من المالك قبل تسليمها (غير المالك يرى 404)،
 * وكل نداء بيانات في /api/admin/* يتحقق مرة ثانية في السيرفر، وثالثة في القاعدة (RLS ودوال is_owner).
 */
export default function AdminPage() {
  if (!accountsConfigured) notFound();
  return <AdminScreen />;
}
