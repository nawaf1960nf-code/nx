"use client";

import { useId, type ReactNode } from "react";
import { cn } from "./cn";
import { useModalDialog } from "./sheet";

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** أزرار القرار. الفعل الآمن (إلغاء) أولًا في الترتيب حتى يأخذ التركيز. */
  actions: ReactNode;
  /** للتأكيدات الخطرة: يُعلَن كتنبيه لقارئ الشاشة. */
  alert?: boolean;
}

/** مربع قرار قصير في وسط الشاشة (تأكيد حذف، خروج بدون حفظ). */
export function Dialog({ open, onClose, title, description, children, actions, alert = false }: DialogProps) {
  const dialog = useModalDialog(open, onClose);
  const titleId = useId();
  const descriptionId = useId();

  return (
    <dialog
      {...dialog}
      role={alert ? "alertdialog" : undefined}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      className={cn(
        "ui-dialog fixed inset-0 m-auto h-fit max-h-[88dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto overscroll-contain p-0",
        "rounded-2xl bg-raised text-fg shadow-e3 backdrop:bg-scrim open:animate-pop-in backdrop:open:animate-fade-in",
      )}
    >
      <div className="p-6">
        <h2 id={titleId} className="font-display text-xl font-bold">
          {title}
        </h2>
        {description && (
          <p id={descriptionId} className="mt-2 text-muted">
            {description}
          </p>
        )}
        {children && <div className="mt-4">{children}</div>}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{actions}</div>
      </div>
    </dialog>
  );
}
