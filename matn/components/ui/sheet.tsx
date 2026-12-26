"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type MouseEvent, type ReactNode, type SyntheticEvent } from "react";
import { useT } from "@/lib/i18n/react";
import { cn } from "./cn";
import { IconButton } from "./icon-button";

/**
 * يربط حالة open بعنصر <dialog> الأصلي: showModal يعطينا حبس التركيز،
 * مفتاح Esc، وتعطيل ما خلف النافذة بدون مكتبة.
 */
export function useModalDialog(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // الصفحة المخفية (Activity في نكست) تبقى في الشجرة: نافذة مفتوحة فيها تعطّل كل ما تحتها.
  // نغلقها عند الإخفاء أو الإزالة بدون تغيير حالة الأب، فترجع مفتوحة لو رجعت الصفحة.
  const closedByCleanup = useRef(false);
  useEffect(() => {
    const dialog = ref.current;
    return () => {
      if (dialog?.open) {
        closedByCleanup.current = true;
        dialog.close();
      }
    };
  }, []);

  return {
    ref,
    // Esc: نترك القرار للأب حتى تبقى الحالة مصدرًا واحدًا.
    onCancel: (event: SyntheticEvent<HTMLDialogElement>) => {
      event.preventDefault();
      onClose();
    },
    // الضغط على الخلفية المعتمة يصل هدفه عنصر dialog نفسه.
    onClick: (event: MouseEvent<HTMLDialogElement>) => {
      if (event.target === event.currentTarget) onClose();
    },
    // إغلاق من المتصفح (مثلاً form method=dialog): نزامن الحالة.
    onClose: () => {
      if (closedByCleanup.current) {
        closedByCleanup.current = false;
        return;
      }
      if (open) onClose();
    },
  };
}

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** أزرار ثابتة أسفل الورقة (قريبة من الإبهام). */
  footer?: ReactNode;
}

/** ورقة سفلية على الجوال، ونافذة وسطية على الشاشات العريضة. */
export function Sheet({ open, onClose, title, description, children, footer }: SheetProps) {
  const { t } = useT();
  const dialog = useModalDialog(open, onClose);
  const titleId = useId();
  const descriptionId = useId();

  return (
    <dialog
      {...dialog}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      className={cn(
        "fixed inset-x-0 bottom-0 top-auto m-0 mx-auto max-h-[88dvh] w-full max-w-xl overflow-hidden p-0",
        "rounded-t-2xl bg-raised text-fg shadow-e3 backdrop:bg-scrim",
        "open:flex open:animate-sheet-in open:flex-col backdrop:open:animate-fade-in",
        "md:inset-y-0 md:my-auto md:h-fit md:rounded-2xl md:open:animate-pop-in",
      )}
    >
      <div className="mx-auto mt-2 h-1.5 w-11 shrink-0 rounded-full bg-border md:hidden" aria-hidden="true" />
      <header className="flex items-start justify-between gap-3 ps-5 pe-2 pt-2 md:pt-4">
        <div className="min-w-0 pt-2">
          <h2 id={titleId} className="font-display text-xl font-bold">
            {title}
          </h2>
          {description && (
            <p id={descriptionId} className="mt-1 text-sm text-muted">
              {description}
            </p>
          )}
        </div>
        <IconButton label={t("action.close")} icon={<X />} onClick={onClose} />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
      {footer && <footer className="flex flex-col gap-2 border-t border-border px-5 pt-4 pb-[calc(1rem+var(--safe-bottom))] md:pb-5">{footer}</footer>}
    </dialog>
  );
}
