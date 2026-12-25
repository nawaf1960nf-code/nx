import Link from "next/link";
import { ChevronRight } from "lucide-react";

/** رابط رجوع صغير أعلى الصفحات الفرعية. السهم ينعكس مع اتجاه الكتابة. */
export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="-ms-2 mb-1 inline-flex min-h-touch items-center gap-1 rounded-md px-2 font-medium text-muted transition-ui hover:text-fg" data-testid="back-link">
      <ChevronRight className="size-5 ltr:-scale-x-100" aria-hidden="true" />
      {label}
    </Link>
  );
}
