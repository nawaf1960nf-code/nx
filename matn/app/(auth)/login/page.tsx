import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/login-form";
import { NotConfigured } from "@/components/auth/not-configured";
import { accountsConfigured } from "@/lib/env/public";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("auth.login.title"), robots: { index: false, follow: false } };

export default function LoginPage() {
  return accountsConfigured ? <LoginForm /> : <NotConfigured />;
}
