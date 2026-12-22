import { CaretLeft, CaretRight } from "@phosphor-icons/react";
import { cx, Spinner } from "@medilink/ui";
import { formatDate, formatTime, kigaliDate, kigaliHour } from "@medilink/ui/i18n";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

/*
 * Choosing a time (upgrade 18 §4): a week strip of days, then the free times of the chosen day in
 * Morning / Afternoon / Evening, then a bar that shows how long the time is held. Only times the
 * server returned; nothing is "probably free".
 */

/** Noon in Kigali on a calendar date, so formatting never slips a day. */
const noon = (date: string) => `${date}T12:00:00+02:00`;

export interface WeekDay {
  /** YYYY-MM-DD (Kigali). */
  date: string;
  /** Free times that day (0: shown, but not choosable). */
  free: number;
}

export function WeekStrip({
  label,
  days,
  value,
  onChange,
  onPrev,
  onNext,
  prevDisabled = false,
  nextDisabled = false,
}: {
  label: string;
  days: WeekDay[];
  value: string | null;
  onChange: (date: string) => void;
  onPrev?: () => void;
  onNext?: () => void;
  prevDisabled?: boolean;
  nextDisabled?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? "rw";
  const today = kigaliDate();
  const arrow =
    "grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-fg-secondary transition-colors duration-150 hover:bg-subtle hover:text-fg disabled:cursor-not-allowed disabled:text-fg-muted disabled:opacity-50 disabled:hover:bg-transparent";
  const first = days[0]?.date;
  const last = days[days.length - 1]?.date;
  const month = (date: string) => formatDate(noon(date), lang, { month: "long", year: "numeric" });
  const range = first && last ? [...new Set([month(first), month(last)])].join(" – ") : "";
  return (
    <div className="flex flex-col gap-1">
      {/* the week's month above the days, the arrows beside it: every day keeps a full target */}
      <div className="flex min-h-11 items-center justify-between gap-2">
        <p className="m-0 text-body-sm font-medium text-fg" aria-live="polite">
          {range}
        </p>
        {(onPrev || onNext) && (
          <div className="-mr-2 flex">
            {onPrev && (
              <button
                type="button"
                onClick={onPrev}
                disabled={prevDisabled}
                aria-label={t("dashboard.week.previous")}
                className={arrow}
              >
                <CaretLeft aria-hidden="true" className="size-5" />
              </button>
            )}
            {onNext && (
              <button
                type="button"
                onClick={onNext}
                disabled={nextDisabled}
                aria-label={t("dashboard.week.next")}
                className={arrow}
              >
                <CaretRight aria-hidden="true" className="size-5" />
              </button>
            )}
          </div>
        )}
      </div>
      <div role="group" aria-label={label} className="grid grid-cols-7 gap-1">
        {days.map((day) => {
          const selected = day.date === value;
          const none = day.free === 0;
          return (
            <button
              key={day.date}
              type="button"
              aria-pressed={selected}
              disabled={none}
              onClick={() => onChange(day.date)}
              className={cx(
                "dash-press flex min-h-14 min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 tabular-nums",
                "disabled:cursor-not-allowed",
                selected
                  ? "bg-primary text-on-primary"
                  : none
                    ? "text-fg-muted"
                    : "text-fg hover:bg-subtle",
              )}
            >
              <span
                className={cx(
                  "max-w-full truncate text-caption font-medium",
                  !selected && (none ? "text-fg-muted" : "text-fg-secondary"),
                )}
              >
                {formatDate(noon(day.date), lang, { weekday: "short" }).replace(".", "")}
              </span>
              <span className={cx("text-body font-semibold", none && !selected && "line-through")}>
                {formatDate(noon(day.date), lang, { day: "numeric" })}
              </span>
              <span
                aria-hidden="true"
                className={cx(
                  "size-1 rounded-full",
                  day.date === today ? (selected ? "bg-on-primary" : "bg-brand") : "bg-transparent",
                )}
              />
              <span className="sr-only">
                {formatDate(noon(day.date), lang, { month: "long" })}
                {none ? `, ${t("dashboard.week.none")}` : ""}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export type DayPart = "morning" | "afternoon" | "evening";

export function dayPart(iso: string): DayPart {
  const hour = kigaliHour(iso);
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  return "evening";
}

export interface TimeChipSlot {
  id: string;
  starts_at: string;
}

/**
 * The free times of a day, grouped. 44 px tall, at least 88 px wide. While a time is being held its
 * chip shows a spinner; a time someone else just took shakes once and stays disabled.
 */
export function TimeChips<S extends TimeChipSlot>({
  slots,
  selectedId,
  holdingId,
  takenIds,
  onSelect,
  headingLevel = 3,
  label,
  detail,
}: {
  slots: S[];
  selectedId: string | null;
  holdingId?: string | null;
  takenIds?: ReadonlySet<string>;
  onSelect: (slot: S) => void;
  headingLevel?: 3 | 4;
  /** Names the chips for screen readers, e.g. "Free times". */
  label?: string;
  /** A second, smaller line on a chip (the doctor when several share the day). */
  detail?: (slot: S) => string | null | undefined;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? "rw";
  const Heading = headingLevel === 3 ? "h3" : "h4";
  const parts: DayPart[] = ["morning", "afternoon", "evening"];
  const busy = Boolean(holdingId);
  return (
    <div aria-label={label} role={label ? "group" : undefined} className="flex flex-col gap-5">
      {parts.map((part) => {
        const inPart = slots.filter((slot) => dayPart(slot.starts_at) === part);
        if (inPart.length === 0) return null;
        return (
          <div key={part} className="flex flex-col gap-2">
            <Heading className="dash-overline m-0 text-fg-muted">
              {t(`dashboard.times.${part}`)}
            </Heading>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2">
              {inPart.map((slot) => {
                const selected = slot.id === selectedId;
                const holding = slot.id === holdingId;
                const taken = takenIds?.has(slot.id) ?? false;
                return (
                  <TimeChip
                    key={slot.id}
                    text={formatTime(slot.starts_at, lang)}
                    detail={detail?.(slot)}
                    selected={selected}
                    holding={holding}
                    taken={taken}
                    disabled={taken || (busy && !holding)}
                    onClick={() => onSelect(slot)}
                  />
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function TimeChip({
  text,
  detail,
  selected,
  holding,
  taken,
  disabled,
  onClick,
}: {
  text: string;
  detail?: string | null | undefined;
  selected: boolean;
  holding: boolean;
  taken: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLButtonElement>(null);
  // shake once when the time is taken under the patient's finger
  const [shake, setShake] = useState(false);
  const wasTaken = useRef(taken);
  useEffect(() => {
    if (taken && !wasTaken.current) {
      setShake(true);
      const id = window.setTimeout(() => setShake(false), 260);
      wasTaken.current = taken;
      return () => window.clearTimeout(id);
    }
    wasTaken.current = taken;
  }, [taken]);
  return (
    <button
      ref={ref}
      type="button"
      aria-pressed={selected}
      aria-busy={holding || undefined}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        "dash-press relative inline-flex min-h-11 min-w-[5.5rem] cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 text-body font-medium tabular-nums",
        "disabled:cursor-not-allowed",
        shake && "dash-shake",
        selected
          ? "border-primary bg-primary text-on-primary"
          : taken
            ? "border-border bg-subtle text-fg-muted line-through"
            : "border-border bg-surface text-fg hover:border-fg-muted disabled:text-fg-muted disabled:hover:border-border",
      )}
    >
      {holding && <Spinner size="sm" />}
      {detail ? (
        <span className="flex min-w-0 flex-col items-center py-1 leading-tight">
          {text}
          <span className="max-w-28 truncate text-caption font-normal opacity-80">{detail}</span>
        </span>
      ) : (
        text
      )}
      {taken && <span className="sr-only">, {t("dashboard.times.taken")}</span>}
    </button>
  );
}

// ---- Hold ------------------------------------------------------------------------------------

function secondsLeft(expiresAt: string): number {
  return Math.max(0, Math.round((Date.parse(expiresAt) - Date.now()) / 1000));
}

export function useSecondsLeft(expiresAt: string | null | undefined): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!expiresAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);
  return expiresAt ? Math.max(0, Math.round((Date.parse(expiresAt) - now) / 1000)) : null;
}

export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/**
 * How long the chosen time is held, from the server's `expires_at`: words and a thin bar that
 * empties. Amber in the last minute; `onExpire` once it reaches zero (the caller releases it).
 */
export function HoldBar({
  expiresAt,
  text,
  onExpire,
  className,
}: {
  expiresAt: string;
  /** The sentence, given the time left ("We're holding this time for 4:32"). */
  text: (time: string) => string;
  onExpire?: () => void;
  className?: string;
}) {
  const left = useSecondsLeft(expiresAt) ?? 0;
  const [total] = useState(() => Math.max(1, secondsLeft(expiresAt)));
  const expired = useRef(false);
  useEffect(() => {
    if (left > 0) {
      expired.current = false;
      return;
    }
    if (expired.current) return;
    expired.current = true;
    onExpire?.();
  }, [left, onExpire]);
  const urgent = left < 60;
  return (
    <div
      className={cx(
        "flex flex-col gap-2 rounded-xl px-3.5 py-2.5",
        urgent ? "bg-attention-bg" : "bg-subtle",
        className,
      )}
    >
      <p
        className={cx(
          "m-0 text-body-sm font-medium tabular-nums",
          urgent ? "text-attention" : "text-fg-secondary",
        )}
      >
        {text(clock(left))}
      </p>
      <span aria-hidden="true" className="block h-1 overflow-hidden rounded-full bg-border">
        <span
          className={cx(
            "block h-full rounded-full transition-[width] duration-1000 ease-linear",
            urgent ? "bg-attention-solid" : "bg-brand",
          )}
          style={{ width: `${Math.min(100, (left / total) * 100)}%` }}
        />
      </span>
    </div>
  );
}
