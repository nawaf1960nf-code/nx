"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState, type ReactNode } from "react";
import { IconButton, Input } from "@/components/ui";
import { useT } from "@/lib/i18n/react";

/** خانة كلمة السر مع زر إظهار. القيمة تبقى في حالة النموذج فقط ولا تُحفظ في أي تخزين. */
export function PasswordField({
  label,
  value,
  onChange,
  autoComplete,
  hint,
  error,
  name,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  hint?: ReactNode;
  error?: ReactNode;
  name: string;
}) {
  const { t } = useT();
  const [visible, setVisible] = useState(false);
  return (
    <Input
      label={label}
      name={name}
      type={visible ? "text" : "password"}
      dir="ltr"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      autoComplete={autoComplete}
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      maxLength={200}
      required
      hint={hint}
      error={error}
      trailing={
        <IconButton label={visible ? t("auth.password.hide") : t("auth.password.show")} icon={visible ? <EyeOff /> : <Eye />} onClick={() => setVisible((v) => !v)} aria-pressed={visible} />
      }
    />
  );
}
