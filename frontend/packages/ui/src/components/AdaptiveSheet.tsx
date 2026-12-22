import * as RadixDialog from "@radix-ui/react-dialog";
import { X } from "@phosphor-icons/react";
import {
  useRef,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";

import { cx } from "../utils/cx";

export interface AdaptiveSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  /** One short line under the title (it also describes the dialog to screen readers). */
  description?: ReactNode;
  /** Accessible label of the close (X) button. */
  closeLabel: string;
  children: ReactNode;
  /** Pinned under the content: the sheet's actions. */
  footer?: ReactNode;
  /** Wide screens: a centred dialog (default) or a 520 px panel from the right edge. */
  desktop?: "dialog" | "side";
  /** Focused when the sheet opens (e.g. the safe choice of a destructive confirmation). */
  initialFocus?: RefObject<HTMLElement | null>;
  className?: string;
}

const WIDE = "(min-width: 48rem)";

function useWide(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia?.(WIDE);
      list?.addEventListener?.("change", onChange);
      return () => list?.removeEventListener?.("change", onChange);
    },
    () => window.matchMedia?.(WIDE).matches ?? false,
    () => false,
  );
}

/** How far (px) or how fast (px/ms) a downward drag must go to close the sheet. */
const CLOSE_DISTANCE = 96;
const CLOSE_VELOCITY = 0.5;

/**
 * One sheet for the patient dashboard (upgrade 18): from the bottom on phones, with a drag handle
 * (swipe down or Escape closes it); on wide screens a centred dialog or a 520 px side sheet. A
 * Radix dialog underneath: focus is trapped, the page behind is inert, and focus goes back to what
 * opened it. Motion comes from the app's `dash-*` classes, so reduced motion turns it off.
 */
export function AdaptiveSheet({
  open,
  onOpenChange,
  title,
  description,
  closeLabel,
  children,
  footer,
  desktop = "dialog",
  initialFocus,
  className,
}: AdaptiveSheetProps) {
  const wide = useWide();
  const form = wide ? desktop : "bottom";
  const opener = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ y: number; t: number; dy: number } | null>(null);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (form !== "bottom" || event.button !== 0) return;
    // the close button keeps its own click
    if ((event.target as HTMLElement).closest("button")) return;
    drag.current = { y: event.clientY, t: event.timeStamp, dy: 0 };
    event.currentTarget.setPointerCapture(event.pointerId);
    if (panel.current) panel.current.style.transition = "none";
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state || !panel.current) return;
    state.dy = Math.max(0, event.clientY - state.y);
    panel.current.style.transform = `translateY(${state.dy}px)`;
  };
  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    drag.current = null;
    const el = panel.current;
    if (!state || !el) return;
    const velocity = state.dy / Math.max(1, event.timeStamp - state.t);
    el.style.transition = "transform 200ms cubic-bezier(0.2, 0.8, 0.2, 1)";
    if (state.dy > CLOSE_DISTANCE || velocity > CLOSE_VELOCITY) {
      el.style.transform = "translateY(100%)";
      onOpenChange(false);
    } else {
      el.style.transform = "";
    }
  };

  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="dash-scrim fixed inset-0 z-40 bg-[var(--ml-scrim,rgb(14_26_20/0.4))]" />
        <RadixDialog.Content
          ref={panel}
          {...(description ? {} : { "aria-describedby": undefined })}
          onOpenAutoFocus={(event) => {
            opener.current = document.activeElement as HTMLElement | null;
            if (initialFocus?.current) {
              event.preventDefault();
              initialFocus.current.focus();
            }
          }}
          onCloseAutoFocus={(event) => {
            // opened from outside a Radix trigger: give focus back to what opened it
            if (opener.current?.isConnected) {
              event.preventDefault();
              opener.current.focus();
            }
            opener.current = null;
          }}
          className={cx(
            "fixed z-50 flex flex-col bg-raised text-fg outline-none",
            "shadow-[var(--ml-shadow-float,var(--ml-shadow-raised))]",
            form === "bottom" &&
              "dash-sheet-bottom inset-x-0 bottom-0 max-h-[92dvh] rounded-t-3xl pb-[env(safe-area-inset-bottom)]",
            form === "dialog" &&
              "dash-dialog top-1/2 left-1/2 max-h-[85dvh] w-[min(32.5rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-3xl",
            form === "side" &&
              "dash-sheet-side inset-y-3 right-3 w-[min(32.5rem,calc(100vw-1.5rem))] rounded-3xl",
            className,
          )}
        >
          <div
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className={cx("shrink-0", form === "bottom" && "touch-none")}
          >
            {form === "bottom" && (
              <span
                aria-hidden="true"
                className="mx-auto mt-2 block h-1 w-9 rounded-full bg-border"
              />
            )}
            <div
              className={cx(
                "flex items-start justify-between gap-4",
                form === "bottom" ? "px-5 pt-3 pb-2" : "px-6 pt-5 pb-3",
              )}
            >
              <div className="flex min-w-0 flex-col gap-1 pt-2">
                <RadixDialog.Title className="m-0 font-heading text-h2 font-semibold text-fg">
                  {title}
                </RadixDialog.Title>
                {description && (
                  <RadixDialog.Description className="m-0 text-body-sm text-fg-secondary">
                    {description}
                  </RadixDialog.Description>
                )}
              </div>
              <RadixDialog.Close
                aria-label={closeLabel}
                className="-mr-2 grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-fg-secondary transition-colors duration-150 hover:bg-subtle hover:text-fg"
              >
                <X aria-hidden="true" className="size-5" />
              </RadixDialog.Close>
            </div>
          </div>
          <div
            className={cx(
              "min-h-0 flex-1 overflow-y-auto overscroll-contain",
              form === "bottom" ? "px-5 pb-5" : "px-6 pb-6",
            )}
          >
            {children}
          </div>
          {footer && (
            <div
              className={cx(
                "flex shrink-0 flex-col-reverse gap-2 border-t border-border sm:flex-row sm:justify-end",
                form === "bottom" ? "px-5 py-3" : "px-6 py-4",
              )}
            >
              {footer}
            </div>
          )}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
