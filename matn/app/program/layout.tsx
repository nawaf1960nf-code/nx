import { AppFrame } from "@/components/shell/app-frame";

export default function SectionLayout({ children }: { children: React.ReactNode }) {
  return <AppFrame>{children}</AppFrame>;
}
