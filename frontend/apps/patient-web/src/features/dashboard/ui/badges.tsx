import type { Booking } from "@medilink/api-client";
import { cx } from "@medilink/ui";
import { formatDate, formatTime, kigaliDate } from "@medilink/ui/i18n";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

/*
 * Small pieces that say what something is, when, and whose (upgrade 18 §4). Colour by meaning:
 * green for confirmed and active, amber for time, red for cancelled, blue-grey for neutral facts.
 * Never colour alone: every badge carries its word.
 */

// ---- Status ----------------------------------------------------------------------------------

export type Tone = "brand" | "attention" | "danger" | "info" | "neutral";

const TONE: Record<Tone, { pill: string; dot: string }> = {
  brand: { pill: "bg-brand-subtle text-on-brand-subtle", dot: "bg-brand" },
  attention: { pill: "bg-attention-bg text-attention", dot: "bg-attention-solid" },
  danger: { pill: "bg-danger-bg text-danger", dot: "bg-danger" },
  info: { pill: "bg-info-bg text-info", dot: "bg-info" },
  neutral: { pill: "bg-subtle text-fg-secondary", dot: "bg-fg-muted" },
};

/** A 24 px pill: a dot and a word. */
export function StatusPill({
  tone,
  children,
  className,
}: {
  tone: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-caption font-medium whitespace-nowrap",
        TONE[tone].pill,
        className,
      )}
    >
      <span aria-hidden="true" className={cx("size-1.5 rounded-full", TONE[tone].dot)} />
      {children}
    </span>
  );
}

export type AppointmentState =
  | "confirmed"
  | "checked_in"
  | "cancelled"
  | "late_cancelled"
  | "no_show"
  | "rescheduled"
  | "answer";

/** What the patient should read for a booking: an open offer outranks the stored status. */
export function appointmentState(booking: Booking): AppointmentState {
  if (booking.pending_change) return "answer";
  if (booking.status === "superseded") return "rescheduled";
  return booking.status;
}

const STATE_TONE: Record<AppointmentState, Tone> = {
  confirmed: "brand",
  checked_in: "info",
  cancelled: "danger",
  late_cancelled: "danger",
  no_show: "neutral",
  rescheduled: "neutral",
  answer: "attention",
};

/** A status in words (`dashboard.status.*`). */
export function StateBadge({ state, className }: { state: AppointmentState; className?: string }) {
  const { t } = useTranslation();
  return (
    <StatusPill tone={STATE_TONE[state]} className={className}>
      {t(`dashboard.status.${state}`)}
    </StatusPill>
  );
}

/** The booking's status in words. */
export function StatusBadge({ booking, className }: { booking: Booking; className?: string }) {
  return <StateBadge state={appointmentState(booking)} className={className} />;
}

// ---- Relative time ---------------------------------------------------------------------------

const MINUTE = 60_000;

/** "Now", "In 25 min", "In 3 h", "Tomorrow", "In 4 days"; days counted in Kigali. */
export function useRelativeTime() {
  const { t } = useTranslation();
  return (iso: string, now: Date = new Date()): string | null => {
    const at = new Date(iso);
    const minutes = Math.round((at.getTime() - now.getTime()) / MINUTE);
    if (minutes < -30) return null;
    if (minutes <= 5) return t("dashboard.relative.now");
    const days = Math.round(
      (Date.parse(kigaliDate(at)) - Date.parse(kigaliDate(now))) / (24 * 60 * MINUTE),
    );
    if (days === 0)
      return minutes < 60
        ? t("dashboard.relative.minutes", { count: minutes })
        : t("dashboard.relative.hours", { count: Math.round(minutes / 60) });
    if (days === 1) return t("dashboard.relative.tomorrow");
    return t("dashboard.relative.days", { count: days });
  };
}

/** Re-renders every minute (relative times, countdowns in minutes). */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** Amber chip with how soon something is ("In 3 days"). Hidden once it is in the past. */
export function RelativeTimeChip({ iso, className }: { iso: string; className?: string }) {
  const now = useNow();
  const text = useRelativeTime()(iso, now);
  if (!text) return null;
  return (
    <span
      className={cx(
        "inline-flex h-6 shrink-0 items-center rounded-full bg-attention-bg px-2.5 text-caption font-medium whitespace-nowrap tabular-nums text-attention",
        className,
      )}
    >
      {text}
    </span>
  );
}

// ---- Live ------------------------------------------------------------------------------------

export type LiveStatus = "live" | "reconnecting" | "offline";

/** Whether the numbers on screen are fresh: a 2 s pulse while live, words otherwise. */
export function LiveIndicator({
  status,
  updatedAt,
  className,
}: {
  status: LiveStatus;
  updatedAt?: string | undefined;
  className?: string;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? "rw";
  return (
    <span
      className={cx(
        "inline-flex items-center gap-2 text-caption font-medium tabular-nums",
        status === "live" ? "text-fg-secondary" : "text-attention",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cx(
          "shrink-0",
          // the shared live dot pulses every 2 s in currentColor (off with reduced motion)
          status === "live" && "ml-live-dot text-brand",
          status === "reconnecting" && "size-2 rounded-full bg-attention-solid",
          status === "offline" && "size-2 rounded-full bg-fg-muted",
        )}
      />
      {t(`dashboard.live.${status}`)}
      {updatedAt && (
        <>
          <span aria-hidden="true">·</span>
          <span>{t("dashboard.queue.updated", { time: formatTime(updatedAt, lang) })}</span>
        </>
      )}
    </span>
  );
}

// ---- People ----------------------------------------------------------------------------------

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

/** Initials colours: a fixed list of token pairs, picked by the name (the same name, the same). */
const AVATAR_TONES = [
  "bg-brand-subtle text-on-brand-subtle",
  "bg-info-bg text-info",
  "bg-violet-bg text-violet",
  "bg-attention-bg text-attention",
  "bg-subtle text-fg-secondary",
] as const;

export function avatarTone(name: string): string {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return AVATAR_TONES[hash % AVATAR_TONES.length]!;
}

export type PersonSize = 24 | 32 | 40 | 56;

const PERSON_SIZE: Record<PersonSize, string> = {
  24: "size-6 text-[0.625rem]",
  32: "size-8 text-caption",
  40: "size-10 text-body-sm",
  56: "size-14 text-h3",
};

/** Photo or initials; decorative (the name is always written next to it). */
export function PersonAvatar({
  name,
  src,
  size = 32,
  className,
  style,
}: {
  name: string;
  src?: string | null | undefined;
  size?: PersonSize;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span
      aria-hidden="true"
      style={style}
      className={cx(
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold tracking-tight",
        PERSON_SIZE[size],
        !src && avatarTone(name),
        className,
      )}
    >
      {src ? (
        <img src={src} alt="" loading="lazy" className="size-full object-cover" />
      ) : (
        initials(name)
      )}
    </span>
  );
}

/** Whose visit or ticket: a 24 px avatar and the first name (shown only with several profiles). */
export function ProfileChip({
  name,
  src,
  className,
}: {
  name: string;
  src?: string | null | undefined;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "inline-flex h-7 max-w-full min-w-0 shrink-0 items-center gap-1.5 rounded-full bg-subtle py-0.5 pr-2.5 pl-0.5 text-caption font-medium text-fg-secondary",
        className,
      )}
    >
      <PersonAvatar name={name} src={src} size={24} />
      <span className="truncate">{name}</span>
    </span>
  );
}

// ---- Dates -----------------------------------------------------------------------------------

export type DateBlockSize = "S" | "M" | "L";

const BLOCK: Record<DateBlockSize, { box: string; day: string; small: string }> = {
  S: {
    box: "size-12 rounded-xl gap-0",
    day: "text-[1.125rem] leading-6",
    small: "text-[0.6875rem] leading-3",
  },
  M: {
    box: "size-16 rounded-2xl gap-0.5",
    day: "text-[1.5rem] leading-7",
    small: "text-caption leading-4",
  },
  L: {
    box: "size-[5.5rem] rounded-2xl gap-0.5",
    day: "text-[2.25rem] leading-10",
    small: "text-caption",
  },
};

/**
 * A visit's date (48, 64 or 88 px): month, the day, the weekday. Today is tinted green. The full
 * date is written for screen readers unless the row already says it (`decorative`).
 */
export function DateBlock({
  iso,
  size = "S",
  decorative = false,
  morph = false,
  className,
}: {
  iso: string;
  size?: DateBlockSize;
  decorative?: boolean;
  /** The detail page's header block: the shared element a row's block morphs into. */
  morph?: boolean;
  className?: string;
}) {
  const { i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? "rw";
  const part = (options: Intl.DateTimeFormatOptions) => formatDate(iso, lang, options);
  const today = kigaliDate(new Date(iso)) === kigaliDate();
  const style = BLOCK[size];
  return (
    <span
      data-date-block=""
      style={morph ? { viewTransitionName: "appt-date" } : undefined}
      className={cx(
        "inline-flex shrink-0 flex-col items-center justify-center text-center tabular-nums",
        today ? "bg-brand-subtle text-on-brand-subtle" : "bg-subtle text-fg",
        style.box,
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cx(
          "font-semibold tracking-[0.06em] uppercase",
          style.small,
          !today && "text-fg-secondary",
        )}
      >
        {part({ month: "short" }).replace(".", "")}
      </span>
      <span aria-hidden="true" className={cx("font-heading font-semibold", style.day)}>
        {part({ day: "numeric" })}
      </span>
      {size !== "S" && (
        <span aria-hidden="true" className={cx(style.small, !today && "text-fg-secondary")}>
          {part({ weekday: "short" })}
        </span>
      )}
      {!decorative && (
        <span className="sr-only">
          {part({ weekday: "long", day: "numeric", month: "long", year: "numeric" })}
        </span>
      )}
    </span>
  );
}
