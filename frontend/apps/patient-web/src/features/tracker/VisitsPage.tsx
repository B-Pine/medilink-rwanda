import type { PatientVisit } from "@medilink/api-client";
import { ArrowRight, Info, MagnifyingGlass, Ticket } from "@phosphor-icons/react";
import { buttonClassName, Skeleton } from "@medilink/ui";
import { formatTime } from "@medilink/ui/i18n";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { paths } from "../../app/paths";
import { PageHeader } from "../dashboard/kit";
import { EmptyState, ErrorState, Panel, QuietLink, TicketPass } from "../dashboard/ui";
import { arrivalKey } from "../dashboard/visits";
import { useProfiles } from "../profile/ProfileLayout";
import { useActiveVisits } from "./TrackerPage";

/**
 * My queue (upgrade 12 §8, upgrade 18 §6.7): today's tickets as passes, each one tap from the live
 * view; beside them how the queue works and where earlier visits are. Earlier visits have no
 * ticket history endpoint yet; their signed records are in Medical records.
 */
export function QueuePage() {
  const { t } = useTranslation();
  const visits = useActiveVisits();
  const active = visits.data?.results ?? [];
  const remote = active.some((v) => v.is_remote && !v.remote_arrival_confirmed_at);
  const showWho = (useProfiles().data?.results.length ?? 0) > 1;
  return (
    <div className="flex flex-col gap-6 lg:gap-8">
      <PageHeader
        title={t("dashboard.queue.title")}
        subtitle={t("dashboard.queue.subtitle")}
        actions={
          <Link
            to={`${paths.findCare}?remote=1`}
            className={buttonClassName({ className: "dash-press" })}
          >
            <MagnifyingGlass aria-hidden="true" weight="bold" className="size-4" />
            {t("dashboard.queue.join")}
          </Link>
        }
      />

      <div className="grid items-start gap-8 xl:grid-cols-12 xl:gap-10">
        <section
          aria-labelledby="queue-today"
          className="flex min-w-0 flex-col gap-4 xl:col-span-8"
        >
          <h2 id="queue-today" className="dash-overline m-0 text-fg-muted">
            {t("dashboard.queue.today")}
          </h2>
          {visits.isPending ? (
            <Skeleton height="15rem" className="rounded-3xl" />
          ) : visits.isError ? (
            <ErrorState
              message={t("dashboard.queue.failed")}
              onRetry={() => void visits.refetch()}
              pending={visits.isFetching}
            />
          ) : active.length ? (
            <div className="flex flex-col gap-6">
              {active.map((visit) => (
                <QueuePass key={visit.visit_id} visit={visit} showWho={showWho} />
              ))}
              {remote && (
                // decision 2026-10: "I'm here" is intent only; reception confirms the arrival
                <p className="m-0 flex items-center gap-2 text-body-sm text-fg-secondary">
                  <Info aria-hidden="true" className="size-5 shrink-0 text-info" />
                  {t("dashboard.queue.remoteNote")}
                </p>
              )}
            </div>
          ) : (
            <EmptyState
              icon={Ticket}
              title={t("dashboard.queue.none")}
              body={t("dashboard.queue.noneBody")}
              headingLevel={3}
              action={
                <Link to={paths.findCare} className={buttonClassName({ className: "dash-press" })}>
                  <MagnifyingGlass aria-hidden="true" className="size-4" />
                  {t("dashboard.findCare")}
                </Link>
              }
            />
          )}
        </section>

        <Panel className="xl:sticky xl:top-[5.5rem] xl:col-span-4">
          <section aria-labelledby="queue-how" className="flex flex-col gap-4 px-5 py-5 sm:px-6">
            <h2 id="queue-how" className="m-0 text-body font-semibold text-fg">
              {t("dashboard.queue.how.title")}
            </h2>
            <ol className="m-0 flex list-none flex-col gap-4 p-0">
              {(["join", "follow", "called"] as const).map((step, index) => (
                <li key={step} className="flex gap-3 text-body-sm text-fg-secondary">
                  <span
                    aria-hidden="true"
                    className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-subtle text-caption font-semibold text-on-brand-subtle tabular-nums"
                  >
                    {index + 1}
                  </span>
                  {t(`dashboard.queue.how.${step}`)}
                </li>
              ))}
            </ol>
          </section>
          <section
            aria-labelledby="queue-previous"
            className="flex flex-col items-start gap-2 px-5 py-5 sm:px-6"
          >
            <h2 id="queue-previous" className="m-0 text-body font-semibold text-fg">
              {t("dashboard.queue.previous")}
            </h2>
            <p className="m-0 text-body-sm text-fg-secondary">
              {t("dashboard.queue.previousBody")}
            </p>
            <QuietLink to={paths.records}>{t("dashboard.nav.records")}</QuietLink>
          </section>
        </Panel>
      </div>
    </div>
  );
}

/** One of today's tickets: the pass, when it was updated, and the way into the live view. */
function QueuePass({ visit, showWho }: { visit: PatientVisit; showWho: boolean }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? "rw";
  const called = visit.state === "called";
  return (
    <TicketPass
      visit={visit}
      layout="row"
      raised
      showWhose={showWho}
      headingLevel={3}
      headline={
        called ? (
          <span aria-live="assertive">
            {t("tracker.calledTo", { room: visit.service_point ?? "" })}
          </span>
        ) : visit.state !== "waiting" ? (
          t(`dashboard.queue.state.${visit.state}`)
        ) : null
      }
      footer={
        <p className="m-0 flex flex-wrap gap-x-2 gap-y-1 text-caption text-fg-muted">
          <span className="tabular-nums">
            {t("dashboard.queue.updated", { time: formatTime(visit.updated_at, lang) })}
          </span>
          <span aria-hidden="true">·</span>
          <span>{t(`dashboard.queue.arrival.${arrivalKey(visit)}`)}</span>
        </p>
      }
      actions={
        <Link
          to={paths.ticket(visit.visit_id)}
          viewTransition
          className={buttonClassName({ className: "dash-press" })}
        >
          {t("dashboard.queue.viewLive")}
          <span className="sr-only"> · {visit.ticket_number}</span>
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      }
    />
  );
}
