import { AppFrame } from "@/components/shell/app-frame";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AppFrame>{children}</AppFrame>;
}
