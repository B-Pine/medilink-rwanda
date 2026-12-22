import { CaretRight } from "@phosphor-icons/react";
import { cx, Skeleton } from "@medilink/ui";
import {
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { Link } from "react-router";

import { markDateMorph } from "./motion";

/*
 * Lists (upgrade 18 §4): rows in one card split by hairlines, never a card per row. The whole row
 * is the target; its hover sits 4 px inside with 12 px corners. Extra actions (the ⋯ menu) sit
 * beside the row link, never inside it.
 */

export function Rows({
  children,
  label,
  bare = false,
  className,
}: {
  children: ReactNode;
  label?: string;
  /** Inside a card already: no border of its own. */
  bare?: boolean;
  className?: string;
}) {
  return (
    <ul
      aria-label={label}
      className={cx(
        "m-0 flex list-none flex-col p-0 [&>li+li]:border-t [&>li+li]:border-border",
        !bare && "overflow-hidden rounded-2xl border border-border bg-surface",
        className,
      )}
    >
      {children}
    </ul>
  );
}

export interface RowProps {
  to: string;
  leading?: ReactNode;
  title: ReactNode;
  meta?: ReactNode;
  /** Status and whose: shown at the end on wide rows, under the meta on phones. */
  trailing?: ReactNode;
  /** Outside the link (e.g. a ⋯ menu). */
  after?: ReactNode;
  unread?: boolean;
  /** 56 px (one line) or 72 px (two lines). */
  height?: 56 | 72;
  /** The row's date block morphs into the detail page's header. */
  morph?: boolean;
  chevron?: boolean;
  onClick?: () => void;
  className?: string;
}

export function Row({
  to,
  leading,
  title,
  meta,
  trailing,
  after,
  unread = false,
  height = 72,
  morph = false,
  chevron = true,
  onClick,
  className,
}: RowProps) {
  const item = useRef<HTMLLIElement>(null);
  return (
    <li ref={item} className={cx("dash-row flex items-center", className)}>
      {unread && (
        <span
          aria-hidden="true"
          className="absolute top-1/2 left-2 size-2 -translate-y-1/2 rounded-full bg-brand"
        />
      )}
      <Link
        to={to}
        viewTransition
        onClick={(event: MouseEvent) => {
          if (morph && !event.defaultPrevented) markDateMorph(item.current);
          onClick?.();
        }}
        className={cx(
          "flex min-w-0 flex-1 items-center gap-3.5 rounded-xl px-4 py-3 text-fg no-underline sm:gap-4 sm:px-5",
          height === 72 ? "min-h-[4.5rem]" : "min-h-14",
        )}
      >
        {leading}
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={cx("truncate", unread ? "font-semibold" : "font-medium")}>{title}</span>
          {meta && (
            <span className="truncate text-body-sm text-fg-secondary tabular-nums">{meta}</span>
          )}
          {trailing && (
            <span className="mt-1 flex flex-wrap items-center gap-1.5 sm:hidden">{trailing}</span>
          )}
        </span>
        {trailing && <span className="hidden shrink-0 items-center gap-2 sm:flex">{trailing}</span>}
        {chevron && !after && (
          <CaretRight aria-hidden="true" className="size-4 shrink-0 text-fg-muted" />
        )}
      </Link>
      {after && <div className="relative shrink-0 pr-2 sm:pr-3">{after}</div>}
    </li>
  );
}

/** Rows while loading: the same shape (date block, two lines, a pill). */
export function RowsSkeleton({
  rows = 3,
  bare = false,
  leading = "date",
}: {
  rows?: number;
  bare?: boolean;
  leading?: "date" | "avatar" | "none";
}) {
  return (
    <div
      aria-hidden="true"
      className={cx(
        "flex flex-col [&>div+div]:border-t [&>div+div]:border-border",
        !bare && "overflow-hidden rounded-2xl border border-border bg-surface",
      )}
    >
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex min-h-[4.5rem] items-center gap-4 px-4 py-3 sm:px-5">
          {leading === "date" && <Skeleton className="size-12 rounded-xl" />}
          {leading === "avatar" && <Skeleton round className="size-8" />}
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton height="0.875rem" width={index % 2 ? "45%" : "60%"} className="rounded-sm" />
            <Skeleton height="0.75rem" width={index % 2 ? "55%" : "35%"} className="rounded-sm" />
          </div>
          <Skeleton className="hidden h-6 w-20 rounded-full sm:block" />
        </div>
      ))}
    </div>
  );
}

// ---- Segmented control -----------------------------------------------------------------------

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  count?: number | undefined;
}

/**
 * Two to four views of one list (Upcoming / Past / Cancelled). Pressed buttons in a group (the
 * list below is one region whose rows change); arrow keys move between them, and the selected
 * pill slides rather than jumps.
 */
export function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: SegmentOption<T>[];
  className?: string;
}) {
  const group = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const button = group.current?.querySelector<HTMLElement>("[aria-pressed='true']");
      if (button) setPill({ x: button.offsetLeft, w: button.offsetWidth });
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    if (group.current) observer?.observe(group.current);
    return () => observer?.disconnect();
  }, [value, options.length]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const buttons = Array.from(group.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0) return;
    event.preventDefault();
    const rtl = getComputedStyle(group.current!).direction === "rtl";
    const step = (event.key === "ArrowRight") !== rtl ? 1 : -1;
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? buttons.length - 1
          : (index + step + buttons.length) % buttons.length;
    buttons[next]?.focus();
    onChange(options[next]!.value);
  };

  return (
    <div className={cx("-mx-1 max-w-full overflow-x-auto px-1 py-1", className)}>
      <div
        ref={group}
        role="group"
        aria-label={label}
        className="relative inline-flex rounded-xl bg-subtle p-1"
      >
        {pill && (
          <span
            aria-hidden="true"
            className="dash-seg-pill absolute top-1 bottom-1 left-0 rounded-[0.625rem] border border-border bg-surface"
            style={{ width: pill.w, transform: `translateX(${pill.x}px)` }}
          />
        )}
        {options.map((option) => {
          const pressed = value === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={pressed}
              onClick={() => onChange(option.value)}
              onKeyDown={onKeyDown}
              className={cx(
                "relative inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-[0.625rem] px-4 text-body-sm font-medium whitespace-nowrap",
                "transition-colors duration-150",
                pressed ? "text-fg" : "text-fg-secondary hover:text-fg",
                // before the pill is measured (first paint, tests) the pressed button carries it
                !pill && pressed && "border border-border bg-surface",
              )}
            >
              {option.label}
              {option.count !== undefined && option.count > 0 && (
                <span className="text-caption tabular-nums text-fg-muted">{option.count}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Filter chips (whose visits): pressed buttons, the selected one filled. */
export function FilterChips<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string; leading?: ReactNode }[];
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const pressed = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={pressed}
            onClick={() => onChange(option.value)}
            className={cx(
              "dash-press inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full border px-3 text-body-sm font-medium",
              option.leading ? "pl-1" : undefined,
              pressed
                ? "border-fg bg-fg text-page"
                : "border-border bg-surface text-fg-secondary hover:border-fg-muted hover:text-fg",
            )}
          >
            {option.leading}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
