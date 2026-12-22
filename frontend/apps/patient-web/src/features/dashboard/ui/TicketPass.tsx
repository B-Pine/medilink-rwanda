import type { PatientVisit } from "@medilink/api-client";
import { cx } from "@medilink/ui";
import { formatTime } from "@medilink/ui/i18n";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { LiveIndicator, ProfileChip, type LiveStatus } from "./badges";
import { NumberRoll } from "./primitives";

/*
 * A queue ticket as a pass (upgrade 18 §4): a tinted band with the number, notches cut by a
 * radial-gradient mask and a perforated line, then the facts the facility sent. Brand solid when
 * the patient is called. Nothing here is estimated by us: no estimate means "No estimate yet".
 */

export function visitService(visit: PatientVisit, lang: string): string {
  return visit.service_name_i18n[lang as "rw"] || visit.service_name_i18n.en || "";
}

/** The facility's own estimate, or why there is none, or null. */
export function useWaitText() {
  const { t } = useTranslation();
  return (visit: PatientVisit): string | null => {
    if (visit.estimate.min !== null && visit.estimate.max !== null)
      return t("dashboard.queue.wait", { min: visit.estimate.min, max: visit.estimate.max });
    if (visit.estimate.status) return t(`dashboard.queue.noEstimate.${visit.estimate.status}`);
    return null;
  };
}

export function TicketPass({
  visit,
  compact = false,
  showWhose = false,
  live,
  headline,
  actions,
  footer,
  headingLevel = 2,
  layout = "stack",
  raised = false,
  metrics = true,
  className,
}: {
  visit: PatientVisit;
  /** "row": from 768 px the stub sits left of the facts, like a boarding pass. */
  layout?: "stack" | "row";
  /** The page's one raised object: no outline, a shadow that follows the notches. */
  raised?: boolean;
  /** People ahead and the estimate; off where the page shows them larger (the live tracker). */
  metrics?: boolean;
  /** The list form: a smaller number, the metrics on one line. */
  compact?: boolean;
  /** Several profiles on the account: say whose ticket this is. */
  showWhose?: boolean;
  /** Freshness of the numbers; omitted where the page shows it elsewhere. */
  live?: LiveStatus | undefined;
  /** One line under the band: what is happening now (tracker states, "Go to Room 4 now"). */
  headline?: ReactNode;
  actions?: ReactNode;
  /** Extra rows inside the pass, under the metrics (e.g. "Now at: Doctor"). */
  footer?: ReactNode;
  headingLevel?: 2 | 3;
  className?: string;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? "rw";
  const called = visit.state === "called";
  const wait = useWaitText()(visit);
  const service = visitService(visit, lang);
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const titleId = `pass-${visit.visit_id}`;
  const waiting = visit.state === "waiting";
  const row = layout === "row";

  return (
    <article
      aria-labelledby={titleId}
      className={cx(
        "flex flex-col",
        row && "dash-pass-row",
        raised && "dash-pass-raised",
        className,
      )}
    >
      {/* the band: the number and where */}
      <div
        className={cx(
          "dash-pass-top relative flex flex-col rounded-t-3xl border border-b-0 transition-colors duration-300",
          compact ? "gap-2 px-5 pt-4 pb-5" : "gap-3 px-5 pt-5 pb-6 sm:px-7 sm:pt-6",
          row &&
            "md:w-[44%] md:shrink-0 md:justify-center md:rounded-tr-none md:rounded-bl-3xl md:border-r-0 md:border-b md:py-7",
          called
            ? "border-primary bg-primary text-on-primary"
            : cx(
                raised ? "border-transparent" : "border-border",
                "bg-brand-subtle text-on-brand-subtle",
              ),
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col">
            <span className={cx("dash-overline", called ? "opacity-90" : "text-on-brand-subtle")}>
              {t("dashboard.queue.ticket")}
            </span>
            <Heading id={titleId} className="m-0 truncate text-body font-semibold">
              {visit.facility_name}
            </Heading>
          </div>
          {live && !called && <LiveIndicator status={live} className="mt-0.5" />}
        </div>
        <p
          className={cx(
            "m-0",
            compact
              ? "font-heading text-[2.5rem] leading-none font-semibold tracking-[-0.03em] tabular-nums"
              : "dash-ticket-number",
          )}
        >
          {visit.ticket_number}
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {service && (
            <span className={cx("text-body-sm", called ? "opacity-90" : "text-fg-secondary")}>
              {service}
            </span>
          )}
          {showWhose && <ProfileChip name={visit.patient_display_name} />}
        </div>
        {/* the perforation between the two halves */}
        <span aria-hidden="true" className="dash-perforation absolute inset-x-5 bottom-0" />
      </div>

      {/* the body: what is happening, the facility's numbers */}
      <div
        className={cx(
          "dash-pass-bottom flex flex-col rounded-b-3xl border border-t-0 bg-surface",
          raised ? "border-transparent" : "border-border",
          compact ? "gap-3 px-5 pt-5 pb-4" : "gap-5 px-5 pt-6 pb-5 sm:px-7 sm:pb-6",
          row &&
            "md:min-w-0 md:flex-1 md:justify-center md:rounded-tr-3xl md:rounded-bl-none md:border-t md:border-l-0 md:py-7",
        )}
      >
        {headline && (
          <div className={cx("text-fg", compact ? "text-body font-medium" : "dash-h2")}>
            {headline}
          </div>
        )}
        {waiting && metrics && (
          <dl
            className={cx(
              "m-0 grid gap-x-6 gap-y-3",
              visit.leave_by ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2",
            )}
          >
            <div className="flex min-w-0 flex-col gap-0.5">
              <dt className="text-caption font-medium text-fg-muted">
                {t("dashboard.queue.ahead")}
              </dt>
              <dd className="m-0 font-heading text-h1 leading-8 font-semibold tabular-nums text-fg">
                <NumberRoll value={visit.ahead} />
              </dd>
            </div>
            <div className="flex min-w-0 flex-col gap-0.5">
              <dt className="text-caption font-medium text-fg-muted">
                {t("dashboard.queue.estimate")}
              </dt>
              <dd
                className={cx(
                  "m-0 text-body font-medium tabular-nums sm:pt-1",
                  wait && visit.estimate.min !== null ? "text-attention" : "text-fg-secondary",
                )}
              >
                {wait ?? t("dashboard.queue.noEstimateYet")}
              </dd>
            </div>
            {visit.leave_by && (
              <div className="flex min-w-0 flex-col gap-0.5">
                <dt className="text-caption font-medium text-fg-muted">
                  {t("dashboard.queue.leaveBy")}
                </dt>
                <dd className="m-0 text-body font-medium tabular-nums text-attention sm:pt-1">
                  {formatTime(visit.leave_by, lang)}
                </dd>
              </div>
            )}
          </dl>
        )}
        {footer}
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </article>
  );
}
