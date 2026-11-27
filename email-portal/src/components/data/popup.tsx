"use client";

import { useLayoutEffect, useRef } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Details open in a popup over the current page (PRD §4.1): only one at a time; Escape, the close button or a click
 * outside closes it; the page underneath keeps its tab, filters and scroll position. Full screen on phones.
 */
export function Popup({
  open,
  onClose,
  title,
  description,
  wide = false,
  actions,
  besideTitle,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Large popups (details): grey body holding panels, like the prototype. Small ones (forms): white body. */
  wide?: boolean;
  /** Buttons in the header, left of the close button (prototype .pop-h .actions). */
  actions?: React.ReactNode;
  /** Shown next to the title, e.g. a status pill or a Rename link. */
  besideTitle?: React.ReactNode;
  children: React.ReactNode;
}) {
  // Where focus was when the popup opened (a table row, a number…). Popups here open from many places and are removed
  // as soon as they close, so focus is put back explicitly — keyboard users keep their place (WCAG 2.4.3).
  const returnTo = useRef<HTMLElement | null>(null);
  // A layout effect runs before the dialog's own (passive) effects move focus inside it, so this sees the opener.
  useLayoutEffect(() => {
    if (!open) return;
    const active = document.activeElement;
    returnTo.current = active instanceof HTMLElement && active !== document.body ? active : null;
    return () => {
      const el = returnTo.current;
      // After the popup's own clean-up has run.
      setTimeout(() => {
        if (el && el.isConnected) el.focus();
      }, 0);
    };
  }, [open]);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(o) => (o ? undefined : onClose())}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-[rgba(10,12,16,0.45)]" />
        <DialogPrimitive.Content
          className={cn(
            "fixed z-50 flex flex-col overflow-hidden text-ink shadow-panel focus:outline-none",
            // Phones: full screen. Larger screens: centred card that scrolls inside.
            "inset-0 max-sm:h-dvh sm:inset-auto sm:top-1/2 sm:left-1/2 sm:max-h-[calc(100dvh-48px)] sm:w-[calc(100vw-48px)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[14px] sm:border sm:border-line",
            wide ? "bg-page sm:max-w-[1120px]" : "bg-surface sm:max-w-[480px]",
          )}
        >
          <div className="flex flex-none flex-wrap items-center gap-3 border-b border-line bg-surface px-[18px] py-3.5">
            <div className="flex min-w-0 flex-[1_1_calc(100%-48px)] flex-col gap-0.5 sm:flex-1">
              <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                <DialogPrimitive.Title
                  className={cn(
                    "min-w-0 truncate font-semibold tracking-[-0.01em]",
                    wide ? "text-[1.3rem]" : "text-[1.1rem]",
                  )}
                >
                  {title}
                </DialogPrimitive.Title>
                {besideTitle}
              </div>
              {description ? (
                <DialogPrimitive.Description className="text-[0.88rem] text-subtle">
                  {description}
                </DialogPrimitive.Description>
              ) : (
                <DialogPrimitive.Description className="sr-only">Details</DialogPrimitive.Description>
              )}
            </div>
            {actions ? (
              <div className="order-3 flex basis-full flex-wrap items-center gap-2 sm:order-none sm:basis-auto">
                {actions}
              </div>
            ) : null}
            <DialogPrimitive.Close
              aria-label="Close"
              className="grid size-[34px] flex-none place-items-center rounded-lg text-subtle hover:bg-sunk hover:text-ink focus-visible:outline-2 focus-visible:outline-brand"
            >
              <X className="size-5" aria-hidden />
            </DialogPrimitive.Close>
          </div>
          <div className={cn("flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto", wide ? "p-5" : "p-[22px]")}>
            {children}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
