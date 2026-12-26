import type { Metadata } from "next";
import { NotConfigured } from "@/components/auth/not-configured";
import { SignupForm } from "@/components/auth/signup-form";
import { accountsConfigured } from "@/lib/env/public";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("auth.signup.title"), robots: { index: false, follow: false } };

export default function SignupPage() {
  return accountsConfigured ? <SignupForm /> : <NotConfigured />;
}
