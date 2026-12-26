"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type MouseEvent, type PointerEvent, type ReactNode, type SyntheticEvent } from "react";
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
    if (!open && dialog.open) {
      // سحب للإغلاق: الإزاحة المكتوبة على العنصر تُزال في نفس لحظة الإغلاق، فيكمل انتقال الخروج من مكان الإصبع.
      dialog.style.transform = "";
      dialog.style.transition = "";
      dialog.style.removeProperty("--sheet-drag");
      dialog.close();
    }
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

const DRAG_CLOSE_PX = 120;
const DRAG_CLOSE_VELOCITY = 0.55;

/**
 * سحب الورقة لتحت يتبع الإصبع، وإفلاتها بعد مسافة أو بسرعة كافية يغلقها؛ غير ذلك ترجع بنابض.
 * فقط للورقة السفلية (الجوال) ومن منطقة المقبض والعنوان، فلا يتعارض مع تمرير المحتوى.
 */
function useDragToDismiss(ref: React.RefObject<HTMLDialogElement | null>, onClose: () => void) {
  const drag = useRef<{ id: number; startY: number; y: number; t: number; v: number; moved: boolean } | null>(null);
  const isSheet = () => typeof window !== "undefined" && !window.matchMedia("(min-width: 48rem)").matches;

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !isSheet()) return;
    if ((event.target as Element).closest("button, a, input, select, textarea, [role='tab']")) return;
    drag.current = { id: event.pointerId, startY: event.clientY, y: event.clientY, t: event.timeStamp, v: 0, moved: false };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const state = drag.current;
    const dialog = ref.current;
    if (!state || !dialog || event.pointerId !== state.id) return;
    const dy = Math.max(0, event.clientY - state.startY);
    const dt = Math.max(1, event.timeStamp - state.t);
    state.v = (event.clientY - state.y) / dt;
    state.y = event.clientY;
    state.t = event.timeStamp;
    if (!state.moved && dy < 4) return;
    state.moved = true;
    dialog.dataset.dragging = "";
    dialog.style.transform = `translateY(${dy}px)`;
    dialog.style.setProperty("--sheet-drag", String(Math.min(0.85, dy / Math.max(1, dialog.offsetHeight))));
  };
  const onPointerEnd = (event: PointerEvent<HTMLElement>) => {
    const state = drag.current;
    const dialog = ref.current;
    drag.current = null;
    if (!state || !dialog || !state.moved) return;
    delete dialog.dataset.dragging;
    const dy = Math.max(0, event.clientY - state.startY);
    if (event.type !== "pointercancel" && (dy > DRAG_CLOSE_PX || state.v > DRAG_CLOSE_VELOCITY)) {
      onClose();
      return;
    }
    dialog.style.transition = "transform var(--dur-slow) var(--ease-spring)";
    dialog.style.transform = "";
    dialog.style.removeProperty("--sheet-drag");
    dialog.addEventListener("transitionend", () => (dialog.style.transition = ""), { once: true });
  };
  return { onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd };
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
  const dragHandlers = useDragToDismiss(dialog.ref, onClose);
  const titleId = useId();
  const descriptionId = useId();

  return (
    <dialog
      {...dialog}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      className={cn(
        "ui-sheet fixed inset-x-0 bottom-0 top-auto m-0 mx-auto max-h-[88dvh] w-full max-w-xl overflow-hidden p-0",
        "rounded-t-2xl bg-raised text-fg shadow-e3 backdrop:bg-scrim",
        "open:flex open:animate-sheet-in open:flex-col backdrop:open:animate-fade-in",
        "md:inset-y-0 md:my-auto md:h-fit md:rounded-2xl md:open:animate-pop-in",
      )}
    >
      {/* منطقة السحب: المقبض والعنوان. touch-none حتى لا يسحب المتصفح الصفحة بدل الورقة. */}
      <div {...dragHandlers} className="shrink-0 max-md:touch-none max-md:cursor-grab">
      <div className="knurl mx-auto mt-2 h-1.5 w-12 rounded-full bg-border-strong/60 md:hidden" aria-hidden="true" />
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
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
      {footer && <footer className="flex flex-col gap-2 border-t border-border px-5 pt-4 pb-[calc(1rem+var(--safe-bottom))] md:pb-5">{footer}</footer>}
    </dialog>
  );
}
