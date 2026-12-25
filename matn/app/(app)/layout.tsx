import { AppFrame } from "@/components/shell/app-frame";

/**
 * كل الأقسام ذات شريط التنقل تعيش داخل هذه المجموعة فيبقى الهيكل ثابتًا بين الصفحات.
 * شاشة التمرين (/workout) تبقى خارجها عمدًا: بلا تنقل.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppFrame>{children}</AppFrame>;
}
