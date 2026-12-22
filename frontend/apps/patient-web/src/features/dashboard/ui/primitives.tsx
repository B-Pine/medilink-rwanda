import {
  ArrowRight,
  Check,
  CloudSlash,
  Copy,
  WarningCircle,
  type Icon,
} from "@phosphor-icons/react";
import { Button, cx, Spinner, type ButtonProps } from "@medilink/ui";
import { useEffect, useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

/*
 * The dashboard's primitives (upgrade 18 §4). Flat page; a card is the surface with a hairline and
 * no shadow; one floating shadow for what floats. Weights 400–600, tabular figures for anything
 * that counts, at most three text sizes in a card.
 */

// ---- Action: the dashboard's button ----------------------------------------------------------

export type ActionSize = "sm" | "md" | "lg";

const ACTION_SIZE: Record<ActionSize, string> = {
  sm: "dash-target min-h-9 px-3.5 text-body-sm",
  md: "px-4",
  lg: "px-5",
};

export interface ActionProps extends Omit<ButtonProps, "size" | "loading" | "iconStart"> {
  /** 36, 44 or 48 px tall. */
  size?: ActionSize;
  /**
   * Waiting for the server: a spinner takes the leading icon's place (or covers the label), the
   * width stays the same and further presses do nothing.
   */
  pending?: boolean;
  /** Leading icon (20 px); the spinner replaces it while pending. */
  icon?: ReactNode;
  block?: boolean;
}

export function Action({
  variant = "secondary",
  size = "md",
  pending = false,
  icon,
  block = false,
  asChild = false,
  className,
  children,
  onClick,
  ...props
}: ActionProps) {
  const lead = icon ? (
    <span aria-hidden="true" className="grid size-5 shrink-0 place-items-center">
      {pending ? <Spinner size="sm" /> : icon}
    </span>
  ) : undefined;
  return (
    <Button
      variant={variant}
      size={size === "sm" ? "sm" : size}
      fullWidth={block}
      asChild={asChild}
      iconStart={lead}
      // busy, not disabled: the button keeps its colour and focus; presses are ignored below
      aria-busy={pending || undefined}
      onClick={(event) => {
        if (pending) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
      className={cx("dash-press relative", ACTION_SIZE[size], className)}
      {...props}
    >
      {asChild || icon || !pending ? (
        children
      ) : (
        <>
          <span className="invisible">{children}</span>
          <span className="absolute inset-0 grid place-items-center">
            <Spinner size="sm" />
          </span>
        </>
      )}
    </Button>
  );
}

// ---- Surfaces --------------------------------------------------------------------------------

type SurfaceProps = {
  as?: "div" | "section" | "article" | "aside";
  className?: string;
  children: ReactNode;
} & Omit<ComponentPropsWithoutRef<"section">, "children" | "className">;

/** A card: the surface, a 1 px hairline, 16 px corners, 20/24 px padding, no shadow. */
export function Card({ as: Component = "section", className, children, ...props }: SurfaceProps) {
  return (
    <Component
      className={cx("rounded-2xl border border-border bg-surface p-5 sm:p-6", className)}
      {...props}
    >
      {children}
    </Component>
  );
}

/** The one raised object of a page (the next visit, the empty start): no outline, a soft lift. */
export function HeroCard({
  as: Component = "section",
  className,
  children,
  flush = false,
  ...props
}: SurfaceProps & {
  /** Bands and footers run edge to edge; the parts pad themselves. */
  flush?: boolean;
}) {
  return (
    <Component
      className={cx(
        "rounded-[1.75rem] bg-surface shadow-hero",
        flush ? "overflow-hidden" : "p-5 sm:p-7",
        className,
      )}
      {...props}
    >
      {children}
    </Component>
  );
}

/** Small uppercase label (12/16, +0.06em). Never a heading. */
export function Overline({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cx("dash-overline m-0 text-fg-muted", className)}>{children}</p>;
}

/** A card's title row: an H2 (18/26) and one quiet link on the right. */
export function CardHeader({
  id,
  title,
  action,
  level = 2,
  compact = false,
  className,
}: {
  id: string;
  title: ReactNode;
  action?: { to: string; label: string } | undefined;
  level?: 2 | 3;
  /** A panel's section: the H2 at body size. */
  compact?: boolean;
  className?: string;
}) {
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <div className={cx("flex min-h-8 items-center justify-between gap-3", className)}>
      <Heading
        id={id}
        className={cx(
          "m-0 text-fg",
          level === 2 && !compact ? "dash-h2" : "text-body font-semibold",
        )}
      >
        {title}
      </Heading>
      {action && <QuietLink to={action.to}>{action.label}</QuietLink>}
    </div>
  );
}

/**
 * A list section (2026-12 review: fewer boxes). "open": straight on the page, the heading and its
 * rows, no surface. "panel": one part of a {@link Panel}, split from the next by a hairline.
 */
export function ListSection({
  id,
  title,
  action,
  children,
  variant = "open",
  className,
  as: Component = "section",
}: {
  id: string;
  title: ReactNode;
  action?: { to: string; label: string } | undefined;
  children: ReactNode;
  variant?: "open" | "panel";
  className?: string;
  as?: "section" | "nav";
}) {
  const panel = variant === "panel";
  return (
    <Component
      aria-labelledby={id}
      className={cx("flex min-w-0 flex-col", panel ? "gap-1 py-4 sm:py-5" : "gap-1.5", className)}
    >
      <CardHeader
        id={id}
        title={title}
        action={action}
        compact={panel}
        className={panel ? "px-5 sm:px-6" : undefined}
      />
      {children}
    </Component>
  );
}

/** A soft surface that holds several {@link ListSection}s: no outline, hairlines between parts. */
export function Panel({
  children,
  className,
  label,
}: {
  children: ReactNode;
  className?: string;
  /** Names the panel as a complementary landmark (the overview's side column). */
  label?: string;
}) {
  const Component = label ? "aside" : "div";
  return (
    <Component
      aria-label={label}
      className={cx(
        "flex min-w-0 flex-col rounded-[1.75rem] bg-surface shadow-soft [&>*+*]:border-t [&>*+*]:border-border",
        className,
      )}
    >
      {children}
    </Component>
  );
}

/** "View all" and friends: link colour, an arrow that moves on hover, a 44 px target. */
export function QuietLink({
  to,
  children,
  className,
}: {
  to: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link
      to={to}
      viewTransition
      className={cx(
        "group -my-2 inline-flex min-h-target shrink-0 items-center gap-1 text-body-sm font-medium text-link no-underline hover:underline",
        className,
      )}
    >
      {children}
      <ArrowRight
        aria-hidden="true"
        className="size-4 transition-transform duration-150 group-hover:translate-x-0.5"
      />
    </Link>
  );
}

// ---- Key and value ---------------------------------------------------------------------------

export function KeyValue({
  items,
  columns = 2,
  className,
}: {
  items: { label: ReactNode; value: ReactNode; wide?: boolean }[];
  columns?: 1 | 2;
  className?: string;
}) {
  return (
    <dl className={cx("m-0 grid gap-x-6 gap-y-4", columns === 2 && "sm:grid-cols-2", className)}>
      {items.map((item, index) => (
        <div
          key={index}
          className={cx("flex min-w-0 flex-col gap-0.5", item.wide && "sm:col-span-2")}
        >
          <dt className="text-caption font-medium text-fg-muted">{item.label}</dt>
          <dd className="m-0 break-words text-fg">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

// ---- Timeline --------------------------------------------------------------------------------

export type TimelineState = "done" | "current" | "upcoming" | "stopped";

export function Timeline({
  steps,
  label,
}: {
  steps: { key: string; title: ReactNode; meta?: ReactNode; state: TimelineState }[];
  label?: string;
}) {
  return (
    <ol aria-label={label} className="m-0 flex list-none flex-col p-0">
      {steps.map((step, index) => {
        const last = index === steps.length - 1;
        return (
          <li
            key={step.key}
            aria-current={step.state === "current" ? "step" : undefined}
            className="relative flex gap-3 pb-5 last:pb-0"
          >
            {!last && (
              <span
                aria-hidden="true"
                className={cx(
                  "absolute top-4 bottom-0 left-[5px] w-px",
                  step.state === "done" ? "bg-brand" : "bg-border",
                )}
              />
            )}
            <span
              aria-hidden="true"
              className={cx(
                "relative mt-1.5 size-[11px] shrink-0 rounded-full border-2",
                step.state === "done" && "border-brand bg-brand",
                step.state === "current" && "border-brand bg-surface ring-4 ring-brand-subtle",
                step.state === "upcoming" && "border-border-input bg-surface",
                step.state === "stopped" && "border-danger bg-danger",
              )}
            />
            <div className="flex min-w-0 flex-col">
              <span
                className={cx(
                  step.state === "upcoming" ? "text-fg-secondary" : "text-fg",
                  step.state === "current" && "font-medium",
                )}
              >
                {step.title}
              </span>
              {step.meta && (
                <span className="text-body-sm tabular-nums text-fg-muted">{step.meta}</span>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

// ---- Empty, error, offline -------------------------------------------------------------------

/** Nothing here yet: a 40 px line icon, a title, one sentence, at most one action. */
export function EmptyState({
  icon: StateIcon,
  title,
  body,
  action,
  className,
  headingLevel,
  compact = false,
}: {
  icon: Icon;
  title: ReactNode;
  body?: ReactNode;
  action?: ReactNode;
  className?: string;
  /** A real heading when the empty state is the whole section. */
  headingLevel?: 2 | 3;
  /** Inside a small card: less air above and below. */
  compact?: boolean;
}) {
  const Title = headingLevel === 2 ? "h2" : headingLevel === 3 ? "h3" : "p";
  return (
    <div
      className={cx(
        "flex flex-col items-center gap-2 px-4 text-center text-pretty",
        compact ? "py-6" : "py-10",
        className,
      )}
    >
      <StateIcon aria-hidden="true" weight="light" className="mb-1 size-10 text-fg-muted" />
      <Title className="m-0 max-w-sm text-body font-semibold text-fg">{title}</Title>
      {body && <p className="m-0 max-w-sm text-body-sm text-fg-secondary">{body}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/** Could not load: what failed, inline, and a way to try again. */
export function ErrorState({
  message,
  onRetry,
  pending = false,
  className,
}: {
  message: string;
  onRetry: () => void;
  pending?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      className={cx(
        "flex flex-col items-start gap-3 rounded-2xl border border-border bg-surface p-4 sm:flex-row sm:items-center sm:p-5",
        className,
      )}
    >
      <WarningCircle aria-hidden="true" className="size-5 shrink-0 text-danger" />
      <p className="m-0 flex-1 text-fg">{message}</p>
      <Action size="sm" onClick={onRetry} pending={pending}>
        {t("dashboard.retry")}
      </Action>
    </div>
  );
}

/** Shown under the top bar while the browser is offline. */
export function OfflineBanner({ className }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <p
      role="status"
      className={cx(
        "m-0 flex items-center justify-center gap-2 bg-info-bg px-4 py-2 text-center text-body-sm text-info",
        className,
      )}
    >
      <CloudSlash aria-hidden="true" className="size-5 shrink-0" />
      {t("dashboard.offline")}
    </p>
  );
}

// ---- Numbers that change ----------------------------------------------------------------------

/**
 * A number that rolls when it changes (8 px, 200 ms): the old value leaves upwards, the new one
 * comes in. The width is fixed by the longest of the two so nothing around it moves.
 */
export function NumberRoll({ value, className }: { value: number | string; className?: string }) {
  const [shown, setShown] = useState(value);
  const [leaving, setLeaving] = useState<number | string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  if (value !== shown) {
    setLeaving(shown);
    setShown(value);
  }
  useEffect(() => {
    if (leaving === null) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setLeaving(null), 220);
    return () => window.clearTimeout(timer.current);
  }, [leaving]);
  const width = Math.max(String(shown).length, String(leaving ?? "").length);
  return (
    <span className={cx("dash-num", className)} style={{ minWidth: `${width}ch` }}>
      {leaving !== null && (
        <span aria-hidden="true" className="dash-num-out">
          {leaving}
        </span>
      )}
      <span key={String(shown)} className={leaving !== null ? "dash-num-in" : undefined}>
        {shown}
      </span>
    </span>
  );
}

// ---- Copy ------------------------------------------------------------------------------------

/** Copies a code; the label turns into "Copied" for two seconds (no toast needed for that). */
export function CopyButton({
  value,
  label,
  className,
  onCopied,
}: {
  value: string;
  label: string;
  className?: string;
  onCopied?: () => void;
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(id);
  }, [copied]);
  return (
    <Action
      size="sm"
      variant="secondary"
      className={className}
      icon={copied ? <Check className="size-5 text-brand" /> : <Copy className="size-5" />}
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(
          () => {
            setCopied(true);
            onCopied?.();
          },
          () => undefined,
        );
      }}
    >
      <span aria-live="polite">{copied ? t("dashboard.copied") : label}</span>
    </Action>
  );
}
