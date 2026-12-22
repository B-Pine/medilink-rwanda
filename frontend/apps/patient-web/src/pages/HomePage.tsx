import type { Booking, PatientVisit } from "@medilink/api-client";
import {
  ArrowRight,
  BellSimple,
  BellSimpleRinging,
  CalendarBlank,
  CalendarCheck,
  CalendarPlus,
  EnvelopeSimple,
  CaretRight,
  ChatCircleDots,
  Clock,
  FileText,
  Files,
  Phone,
  PersonSimpleWalk,
  Pill,
  Receipt,
  Scales,
  TestTube,
  Ticket,
  UsersThree,
  type Icon,
} from "@phosphor-icons/react";
import { buttonClassName, cx, Skeleton } from "@medilink/ui";
import { dateFormat, formatDate, formatTime, kigaliDate, kigaliHour } from "@medilink/ui/i18n";
import { useQuery } from "@tanstack/react-query";
import { useState, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { paths } from "../app/paths";
import { useApi } from "../app/services";
import { usePatientMe } from "../auth/queries";
import { PageHeading } from "../components/PageHeading";
import { day, directionsUrl, pick, time } from "../features/booking/discovery";
import { useUpcoming } from "../features/booking/Upcoming";
import { useUnpaidBills, useRwf } from "../features/bills/shared";
import { AppointmentMenu, AppointmentRow, isLive } from "../features/dashboard/AppointmentParts";
import { useComingUp } from "../features/dashboard/ComingUp";
import { firstName, useFacilityProfile } from "../features/dashboard/kit";
import {
  DateBlock,
  EmptyState,
  ErrorState,
  HeroCard,
  ListSection,
  Panel,
  markDateMorph,
  MEDIA,
  Overline,
  PersonAvatar,
  ProfileChip,
  RelativeTimeChip,
  Row,
  Rows,
  RowsSkeleton,
  StatusBadge,
  TicketPass,
  useMediaQuery,
  useStaggerOnce,
} from "../features/dashboard/ui";
import { arrivalKey } from "../features/dashboard/visits";
import { useMyDisputes } from "../features/disputes/shared";
import { medicinesKeys } from "../features/medicines/shared";
import { PushOffBanner } from "../features/notifications";
import {
  notificationKeys,
  safeActionPath,
  useMarkRead,
  useUnreadCount,
} from "../features/notifications/api";
import { useProfiles } from "../features/profile/ProfileLayout";
import { recordsKeys } from "../features/records/RecordsPages";
import { useActiveVisits } from "../features/tracker/TrackerPage";

/*
 * Patient overview `/dashboard` (upgrade 18 §6.3). One question per area:
 *  - the hero: what is happening next (a live ticket, else the next visit, else a calm start);
 *  - four quick actions; the other upcoming visits; the latest signed visits and medicines;
 *  - beside, from 1280 px: what needs an answer, the counts, recent activity, family, 912.
 * Only server data is shown; a missing number says so, it is never guessed.
 */

/** Morning before 12:00, afternoon before 18:00, evening after, in Kigali time. */
function partOfDay(now: Date): "morning" | "afternoon" | "evening" {
  const hour = kigaliHour(now);
  return hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
}

/** "2 Nov" in Kigali time; date-only values ("2026-11-02") are read at midday. */
function useShortDate() {
  const { i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? "rw";
  return (iso: string) => {
    try {
      return dateFormat(lang, { day: "numeric", month: "short", timeZone: "Africa/Kigali" }).format(
        new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso),
      );
    } catch {
      return iso;
    }
  };
}

/** Same cache as the Records and Medicines pages (everyone the account cares for). */
function useRecords() {
  const api = useApi();
  return useQuery({
    queryKey: recordsKeys.list(""),
    queryFn: () => api.clinical.patient.records({}),
  });
}

function useActiveMedicines() {
  const api = useApi();
  return useQuery({
    queryKey: medicinesKeys.list("", "active"),
    queryFn: () => api.pharmacy.patient.list({ status: "active" }),
  });
}

/** Released lab results, the Records page's cache (W7: a new one shows under Attention). */
function useLabResults() {
  const api = useApi();
  return useQuery({
    queryKey: recordsKeys.labResults(""),
    queryFn: () => api.clinical.patient.labResults({}),
  });
}

/** A released result counts as new for a week. */
const RESULT_IS_NEW_MS = 7 * 24 * 3_600_000;

const useShowWho = () => (useProfiles().data?.results.length ?? 0) > 1;

// ---- the hero ---------------------------------------------------------------------------------

/** A live ticket: the pass, its numbers from the facility, then the live view. */
function TicketHero({ visit, more }: { visit: PatientVisit; more: number }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? "rw";
  const showWho = useShowWho();
  const called = visit.state === "called";
  return (
    <div className="flex flex-col gap-3">
      <Overline>{t("dashboard.overview.currentVisit")}</Overline>
      <TicketPass
        visit={visit}
        layout="row"
        raised
        showWhose={showWho}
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
          <>
            <Link
              to={paths.ticket(visit.visit_id)}
              viewTransition
              className={buttonClassName({ className: "dash-press" })}
            >
              {t("dashboard.queue.viewLive")}
            </Link>
            <Link
              to={paths.queue}
              viewTransition
              className={buttonClassName({ variant: "ghost", className: "dash-press" })}
            >
              {t("dashboard.overview.allTickets")}
            </Link>
          </>
        }
      />
      {more > 0 && (
        <Link
          to={paths.queue}
          className="inline-flex min-h-target items-center gap-1 self-start text-body-sm font-medium text-link"
        >
          {t("dashboard.overview.moreTickets", { count: more })}
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      )}
    </div>
  );
}

/** The next visit: when, what, where, who, the code; an open offer comes first, in amber. */
function NextVisitHero({ booking }: { booking: Booking }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? "rw";
  const api = useApi();
  const showWho = useShowWho();
  const facility = useFacilityProfile(booking.facility_slug).data;
  const offer = booking.pending_change;
  const morph = (event: MouseEvent<HTMLElement>) =>
    markDateMorph(event.currentTarget.closest<HTMLElement>("[data-hero]"));
  const where = [booking.facility_name, facility?.sector, facility?.district]
    .filter(Boolean)
    .join(", ");
  // directions only to a place the facility has confirmed (never a guessed pin)
  const directions =
    facility?.verified && facility.lat != null && facility.lng != null
      ? directionsUrl(facility.lat, facility.lng)
      : null;
  return (
    <HeroCard flush data-hero="" aria-labelledby="hero-title">
      {offer && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-attention-bg px-5 py-3 sm:px-7">
          <Clock aria-hidden="true" weight="bold" className="size-5 shrink-0 text-attention" />
          <p className="m-0 min-w-0 flex-1 text-body-sm text-attention">
            <span className="font-semibold">{t("dashboard.overview.offer")}</span>
            <span aria-hidden="true"> · </span>
            <span className="tabular-nums">
              {t("dashboard.overview.answerBy", {
                time: `${day(offer.reply_by, lang, "short")} ${time(offer.reply_by, lang)}`,
              })}
            </span>
          </p>
          <Link
            to={paths.appointment(booking.id)}
            viewTransition
            onClick={morph}
            className={buttonClassName({
              variant: "secondary",
              size: "sm",
              className: "dash-press",
            })}
          >
            {t("dashboard.overview.review")}
          </Link>
        </div>
      )}
      <div className="flex gap-4 p-5 sm:gap-6 sm:p-7">
        {/* the date is also in words below; the block is the picture of it */}
        <span className="hidden sm:block">
          <DateBlock iso={booking.starts_at} size="L" decorative />
        </span>
        <span className="sm:hidden">
          <DateBlock iso={booking.starts_at} size="M" decorative />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Overline>{t("dashboard.overview.nextAppointment")}</Overline>
            <RelativeTimeChip iso={booking.starts_at} />
          </div>
          <div className="flex flex-col gap-1">
            <h2 id="hero-title" className="dash-h2 m-0 text-balance text-fg">
              {pick(booking.service_name_i18n, lang)}
            </h2>
            <p className="m-0 text-body font-medium text-fg tabular-nums">
              {day(booking.starts_at, lang)} · {time(booking.starts_at, lang)}
            </p>
            <p className="m-0 text-body-sm text-fg-secondary">
              {[where, booking.doctor].filter(Boolean).join(" · ")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {showWho && <ProfileChip name={booking.patient_display_name} />}
            {!offer && booking.status !== "confirmed" && <StatusBadge booking={booking} />}
            <span className="text-caption text-fg-muted">
              {t("dashboard.appointments.reference")}{" "}
              <span className="font-mono text-body-sm font-medium tracking-wider text-fg">
                {booking.booking_code}
              </span>
            </span>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-4 sm:px-7">
        <Link
          to={paths.appointment(booking.id)}
          viewTransition
          onClick={morph}
          className={buttonClassName({ className: "dash-press" })}
        >
          {t("dashboard.overview.viewDetails")}
        </Link>
        {directions && (
          <a
            href={directions}
            target="_blank"
            rel="noreferrer"
            className={buttonClassName({ variant: "secondary", className: "dash-press" })}
          >
            {t("dashboard.appointments.directions")}
          </a>
        )}
        <a
          href={api.booking.icsUrl(booking.id)}
          className={buttonClassName({ variant: "ghost", className: "dash-press" })}
        >
          <CalendarPlus aria-hidden="true" className="size-5" />
          {t("booking.flow.addToCalendar")}
        </a>
        <span className="ml-auto">
          <AppointmentMenu booking={booking} />
        </span>
      </div>
    </HeroCard>
  );
}

/** Nothing booked: say so calmly, one way forward. */
function EmptyHero() {
  const { t } = useTranslation();
  return (
    <HeroCard aria-labelledby="hero-title" className="flex flex-col items-start gap-4">
      <CalendarBlank aria-hidden="true" weight="light" className="size-10 text-fg-muted" />
      <div className="flex max-w-md flex-col gap-1">
        <h2 id="hero-title" className="dash-h2 m-0 text-fg">
          {t("dashboard.overview.noUpcomingTitle")}
        </h2>
        <p className="m-0 text-pretty text-fg-secondary">
          {t("dashboard.overview.noUpcomingBody")}
        </p>
      </div>
      <Link
        to={paths.findCare}
        viewTransition
        className={buttonClassName({ variant: "secondary", className: "dash-press" })}
      >
        {t("dashboard.findCare")}
      </Link>
    </HeroCard>
  );
}

/** A live ticket wins, then the next visit, otherwise the calm start. Nothing is estimated. */
function Hero() {
  const { t } = useTranslation();
  const visits = useActiveVisits();
  const upcoming = useUpcoming();
  const active = visits.data?.results ?? [];
  const next = (upcoming.data?.results ?? []).filter(isLive)[0];
  if (active[0]) return <TicketHero visit={active[0]} more={active.length - 1} />;
  if (visits.isPending || upcoming.isPending)
    return <Skeleton height="15rem" className="rounded-3xl" />;
  if (next) return <NextVisitHero booking={next} />;
  if (upcoming.isError)
    return (
      <ErrorState
        message={t("dashboard.appointments.failed")}
        onRetry={() => void upcoming.refetch()}
        pending={upcoming.isFetching}
      />
    );
  return <EmptyHero />;
}

// ---- quick actions ----------------------------------------------------------------------------

function QuickActions() {
  const { t } = useTranslation();
  const actions: { to: string; icon: Icon; label: string }[] = [
    {
      to: `${paths.findCare}?mode=booking`,
      icon: CalendarPlus,
      label: t("dashboard.overview.actions.book"),
    },
    {
      to: `${paths.findCare}?remote=1`,
      icon: Ticket,
      label: t("dashboard.overview.actions.joinToday"),
    },
    { to: paths.family, icon: UsersThree, label: t("dashboard.overview.actions.family") },
    { to: paths.documents, icon: Files, label: t("dashboard.overview.actions.documents") },
  ];
  return (
    <nav aria-label={t("dashboard.overview.quick")}>
      {/* one row of pills: the first is the action people come for; phones scroll it sideways */}
      <ul className="dash-scroller -mx-4 my-0 flex list-none scroll-px-4 gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
        {actions.map((action, index) => (
          <li key={action.to} className="shrink-0 snap-start">
            <Link
              to={action.to}
              viewTransition
              className={cx(
                "dash-press inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-body-sm font-medium whitespace-nowrap no-underline transition-[background-color,box-shadow,transform] duration-150",
                index === 0
                  ? "bg-primary text-on-primary hover:bg-primary-hover"
                  : "bg-surface text-fg shadow-soft hover:bg-subtle",
              )}
            >
              <action.icon
                aria-hidden="true"
                className={cx("size-5", index === 0 ? "text-on-primary" : "text-brand")}
              />
              {action.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// ---- main column: open sections, no boxes ------------------------------------------------------------------------

/** The visits after the hero's (all of them when the hero is a ticket), three at most. */
function UpcomingCard() {
  const { t } = useTranslation();
  const upcoming = useUpcoming();
  const visits = useActiveVisits();
  const showWho = useShowWho();
  const skip = (visits.data?.results.length ?? 0) > 0 ? 0 : 1;
  const all = (upcoming.data?.results ?? []).filter(isLive);
  const rows = all.slice(skip, skip + 3);
  if (upcoming.isSuccess && !visits.isPending && rows.length === 0) return null;
  return (
    <ListSection
      id="upcoming"
      title={t("dashboard.overview.upcoming")}
      action={{ to: paths.appointments, label: t("dashboard.viewAll") }}
    >
      {upcoming.isPending || visits.isPending ? (
        <RowsSkeleton open rows={2} />
      ) : upcoming.isError ? (
        <ErrorState
          message={t("dashboard.appointments.failed")}
          onRetry={() => void upcoming.refetch()}
          pending={upcoming.isFetching}
        />
      ) : (
        <Rows open label={t("dashboard.overview.upcoming")}>
          {rows.map((b) => (
            <AppointmentRow key={b.id} booking={b} showWho={showWho} />
          ))}
        </Rows>
      )}
    </ListSection>
  );
}

/** The last signed visit records, plain-language diagnosis first (as on the Records page). */
function RecentVisitsCard() {
  const { t } = useTranslation();
  const records = useRecords();
  const profiles = useProfiles();
  const people = profiles.data?.results ?? [];
  const nameOf = (id: string) => people.find((p) => p.patient_id === id)?.display_name;
  const rows = (records.data?.results ?? []).slice(0, 3);
  return (
    <ListSection
      id="visits"
      title={t("dashboard.overview.visits.title")}
      action={{ to: paths.records, label: t("dashboard.viewAll") }}
    >
      {records.isPending ? (
        <RowsSkeleton open rows={2} />
      ) : records.isError ? (
        <ErrorState
          message={t("records.loadFailed")}
          onRetry={() => void records.refetch()}
          pending={records.isFetching}
        />
      ) : rows.length ? (
        <Rows open label={t("dashboard.overview.visits.title")}>
          {rows.map((r) => {
            const main = r.diagnoses[0];
            return (
              <Row
                key={r.id}
                to={paths.record(r.id)}
                leading={<DateBlock iso={r.service_date} size="S" />}
                title={main ? main.plain_language || main.display : r.facility_name}
                meta={[main ? r.facility_name : null, t("records.doctor", { name: r.doctor_name })]
                  .filter(Boolean)
                  .join(" · ")}
                trailing={
                  people.length > 1 ? <ProfileChip name={nameOf(r.patient_id) ?? ""} /> : undefined
                }
              />
            );
          })}
        </Rows>
      ) : (
        <EmptyState
          compact
          icon={FileText}
          title={t("dashboard.overview.visits.empty")}
          body={t("dashboard.overview.visits.emptyBody")}
        />
      )}
    </ListSection>
  );
}

function MedicinesCard() {
  const { t } = useTranslation();
  const short = useShortDate();
  const medicines = useActiveMedicines();
  const rows = (medicines.data?.results ?? []).slice(0, 3);
  return (
    <ListSection
      id="medicines"
      title={t("dashboard.overview.medicines.title")}
      action={{ to: paths.medications, label: t("dashboard.viewAll") }}
    >
      {medicines.isPending ? (
        <RowsSkeleton open rows={1} leading="none" />
      ) : medicines.isError ? (
        <ErrorState
          message={t("medicines.failed")}
          onRetry={() => void medicines.refetch()}
          pending={medicines.isFetching}
        />
      ) : rows.length ? (
        <Rows open label={t("dashboard.overview.medicines.title")}>
          {rows.map((row) => (
            <Row
              key={row.id}
              to={paths.medication(row.id)}
              height={56}
              title={t("dashboard.overview.medicines.items", { count: row.item_count })}
              meta={[
                row.facility_name,
                t("dashboard.overview.medicines.until", { date: short(row.expires_at) }),
              ].join(" · ")}
            />
          ))}
        </Rows>
      ) : (
        <p className="m-0 py-2 text-body-sm text-fg-secondary">
          {t("dashboard.overview.medicines.empty")}
        </p>
      )}
    </ListSection>
  );
}

// ---- side column ------------------------------------------------------------------------------

interface Reminder {
  id: string;
  icon: Icon;
  title: string;
  when: string;
  who: string;
  to: string;
  action: string;
}

/**
 * Only real, actionable items: an offer waiting for an answer, a remote ticket that still needs
 * "I'm here", an appointment within a day, a result released in the last week, a date the clinic
 * planned (W7) within two days, a bill with a balance and a dispute that waits for the patient.
 * No medical reminders are invented (medication reminders have no backend yet).
 */
function useReminders(): Reminder[] {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? "rw";
  const upcoming = useUpcoming();
  const visits = useActiveVisits();
  const results = useLabResults();
  const coming = useComingUp();
  const unpaid = useUnpaidBills();
  const disputes = useMyDisputes();
  const rwf = useRwf();
  const profiles = useProfiles();
  const nameOf = (id: string) =>
    profiles.data?.results.find((p) => p.patient_id === id)?.display_name ?? "";
  const short = useShortDate();
  // read the clock once per mount, not on every render
  const [now] = useState(() => Date.now());
  const soon = now + 24 * 3_600_000;
  const reminders: Reminder[] = [];
  for (const r of results.data ?? [])
    if (Date.parse(r.released_at) >= now - RESULT_IS_NEW_MS)
      reminders.push({
        id: `result-${r.id}`,
        icon: TestTube,
        title: t("dashboard.reminders.result"),
        when: `${short(r.released_at)} · ${r.facility_name}`,
        who: nameOf(r.patient_id),
        to: paths.records,
        action: t("dashboard.reminders.readResult"),
      });
  for (const c of coming.data?.results ?? [])
    if (Date.parse(`${c.due_on}T23:59:00+02:00`) <= now + 2 * 24 * 3_600_000)
      reminders.push({
        id: `planned-${c.type}-${c.id}`,
        icon: CalendarCheck,
        title: t("dashboard.reminders.planned", {
          what: t(`dashboard.comingUp.types.${c.type}`),
        }),
        when: `${short(c.due_on)} · ${c.facility_name}`,
        who: nameOf(c.patient_id),
        to: c.type === "follow_up" ? `${paths.findCare}?mode=booking` : paths.appointments,
        action: c.type === "follow_up" ? t("dashboard.comingUp.book") : t("dashboard.viewDetails"),
      });
  for (const b of (upcoming.data?.results ?? []).filter(isLive)) {
    const service = pick(b.service_name_i18n, lang);
    if (b.pending_change)
      reminders.push({
        id: `offer-${b.id}`,
        icon: BellSimpleRinging,
        title: t("dashboard.reminders.answer", { service }),
        when: `${day(b.starts_at, lang, "short")} · ${time(b.starts_at, lang)}`,
        who: b.patient_display_name,
        to: paths.appointment(b.id),
        action: t("dashboard.reminders.reply"),
      });
    else if (Date.parse(b.starts_at) <= soon)
      reminders.push({
        id: `soon-${b.id}`,
        icon: Clock,
        title: t("dashboard.reminders.soon", { service }),
        when: `${day(b.starts_at, lang, "short")} · ${time(b.starts_at, lang)}`,
        who: b.patient_display_name,
        to: paths.appointment(b.id),
        action: t("dashboard.viewDetails"),
      });
  }
  // a bill with something left to pay (S8-F6): the facility's reception takes the payment
  for (const b of (unpaid.data?.results ?? []).slice(0, 3))
    reminders.push({
      id: `bill-${b.id}`,
      icon: Receipt,
      title: t("dashboard.reminders.bill", { amount: rwf(b.balance_rwf) }),
      when: `${short(b.service_date)} · ${b.facility_name}`,
      who: nameOf(b.patient_id),
      to: paths.bill(b.id),
      action: t("dashboard.reminders.seeBill"),
    });
  // a dispute that waits for my answer (S10b): a question from the facility, or its decision
  for (const d of disputes.data?.results ?? [])
    if (d.status === "info_requested" || d.status === "resolved" || d.status === "final_decision")
      reminders.push({
        id: `dispute-${d.id}`,
        icon: Scales,
        title: t(
          d.status === "info_requested"
            ? "dashboard.reminders.disputeQuestion"
            : "dashboard.reminders.disputeAnswer",
        ),
        when: `${short(d.created_at)} · ${d.facility_name}`,
        who: d.patient_display_name,
        to: paths.dispute(d.id),
        action: t("dashboard.reminders.openDispute"),
      });
  for (const v of visits.data?.results ?? [])
    if (arrivalKey(v) === "notYet" && v.state === "waiting")
      reminders.push({
        id: `arrive-${v.visit_id}`,
        icon: PersonSimpleWalk,
        title: t("dashboard.reminders.arrive", { ticket: v.ticket_number }),
        when: v.facility_name,
        who: v.patient_display_name,
        to: paths.ticket(v.visit_id),
        action: t("dashboard.reminders.open"),
      });
  return reminders;
}

/** What needs an answer; hidden when nothing does. Three first, the rest one tap away. */
function Attention({ standalone = false }: { standalone?: boolean }) {
  const { t } = useTranslation();
  const reminders = useReminders();
  const [all, setAll] = useState(false);
  if (reminders.length === 0) return null;
  const shown = all ? reminders : reminders.slice(0, 3);
  const hidden = reminders.length - shown.length;
  const section = (
    <ListSection variant="panel" id="attention" title={t("dashboard.overview.attention.title")}>
      <ul className="m-0 flex list-none flex-col p-0 [&>li+li]:border-t [&>li+li]:border-border">
        {shown.map((r) => (
          <li key={r.id} className="flex items-start gap-3 px-5 py-3 sm:px-6">
            <r.icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-fg-muted" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="flex flex-col gap-0.5">
                <p className="m-0 text-body-sm font-medium text-pretty text-fg">{r.title}</p>
                <p className="m-0 text-caption text-fg-secondary tabular-nums">
                  {[r.when, r.who].filter(Boolean).join(" · ")}
                </p>
              </div>
              <Link
                to={r.to}
                viewTransition
                className="group -my-2 inline-flex min-h-target items-center gap-1 self-start text-body-sm font-medium text-link no-underline hover:underline"
              >
                {r.action}
                <ArrowRight
                  aria-hidden="true"
                  className="size-4 transition-transform duration-150 group-hover:translate-x-0.5"
                />
              </Link>
            </div>
          </li>
        ))}
      </ul>
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="mx-2 min-h-target cursor-pointer rounded-xl border-0 bg-transparent px-3 text-left text-body-sm font-medium text-link hover:bg-subtle sm:px-4"
        >
          {t("dashboard.overview.attention.more", { count: hidden })}
        </button>
      )}
    </ListSection>
  );
  // phones and tablets: right under the hero, on its own soft panel
  return standalone ? <Panel>{section}</Panel> : section;
}

/** Four real counts, each a way into its page. A failed count reads as a dash, never a zero. */
function AtAGlance() {
  const { t } = useTranslation();
  const upcoming = useUpcoming();
  const medicines = useActiveMedicines();
  const records = useRecords();
  const unread = useUnreadCount();
  const items: {
    to: string;
    icon: Icon;
    label: string;
    value: number | undefined;
    failed: boolean;
  }[] = [
    {
      to: paths.appointments,
      icon: CalendarCheck,
      label: t("dashboard.overview.glance.upcoming"),
      value: upcoming.data ? upcoming.data.results.filter(isLive).length : undefined,
      failed: upcoming.isError,
    },
    {
      to: paths.medications,
      icon: Pill,
      label: t("dashboard.overview.glance.medicines"),
      value: medicines.data?.count,
      failed: medicines.isError,
    },
    {
      to: paths.records,
      icon: FileText,
      label: t("dashboard.overview.glance.records"),
      value: records.data?.count,
      failed: records.isError,
    },
    {
      to: paths.notifications,
      icon: ChatCircleDots,
      label: t("dashboard.overview.glance.unread"),
      value: unread.data?.unread,
      failed: unread.isError,
    },
  ];
  return (
    <ListSection variant="panel" as="nav" id="glance" title={t("dashboard.overview.glance.label")}>
      <ul className="m-0 flex list-none flex-col p-0">
        {items.map((item) => (
          <li key={item.to} className="dash-row">
            <Link
              to={item.to}
              viewTransition
              className="flex min-h-12 items-center gap-3 rounded-xl px-5 text-fg no-underline sm:px-6"
            >
              <item.icon aria-hidden="true" className="size-5 shrink-0 text-fg-muted" />
              <span className="min-w-0 flex-1 truncate text-body-sm">{item.label}</span>
              {item.failed ? (
                <span className="font-semibold text-fg-muted">—</span>
              ) : item.value === undefined ? (
                <Skeleton width="1.25rem" height="1rem" className="rounded-sm" />
              ) : (
                <span className="font-semibold tabular-nums">{item.value}</span>
              )}
              <CaretRight aria-hidden="true" className="size-4 shrink-0 text-fg-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </ListSection>
  );
}

const LATEST = { page_size: 5 } as const;

/** The five latest notifications (same cache as the bell); opening one marks it read. */
function RecentActivity() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? "rw";
  const api = useApi();
  const markRead = useMarkRead();
  const latest = useQuery({
    queryKey: notificationKeys.list(LATEST),
    queryFn: () => api.notifications.patient.list(LATEST),
  });
  const rows = latest.data?.results ?? [];
  const when = (iso: string) =>
    kigaliDate(new Date(iso)) === kigaliDate()
      ? formatTime(iso, lang)
      : formatDate(iso, lang, { day: "numeric", month: "short" });
  return (
    <ListSection
      variant="panel"
      id="activity"
      title={t("dashboard.overview.activity")}
      action={{ to: paths.notifications, label: t("dashboard.viewAll") }}
    >
      {latest.isPending ? (
        <RowsSkeleton bare rows={3} leading="none" />
      ) : latest.isError ? (
        <ErrorState
          className="mx-5 sm:mx-6"
          message={t("dashboard.overview.activityFailed")}
          onRetry={() => void latest.refetch()}
          pending={latest.isFetching}
        />
      ) : rows.length ? (
        <Rows bare label={t("dashboard.overview.activity")}>
          {rows.map((n) => (
            <Row
              key={n.id}
              to={safeActionPath(n.action_path) ?? paths.notification(n.id)}
              height={56}
              chevron={false}
              unread={!n.is_read}
              title={n.title}
              meta={when(n.created_at)}
              onClick={() => {
                if (!n.is_read) markRead.mutate(n.id);
              }}
            />
          ))}
        </Rows>
      ) : (
        <EmptyState
          compact
          icon={BellSimple}
          title={t("dashboard.overview.activityEmpty")}
          body={t("dashboard.overview.activityEmptyBody")}
        />
      )}
    </ListSection>
  );
}

/** The people on this account as a strip of faces, each a tap from their page. */
function FamilyStrip() {
  const { t } = useTranslation();
  const profiles = useProfiles();
  const list = profiles.data?.results ?? [];
  return (
    <ListSection
      id="family"
      title={t("dashboard.overview.family")}
      action={{ to: paths.family, label: t("dashboard.overview.manage") }}
    >
      {profiles.isPending ? (
        <div aria-hidden="true" className="flex gap-6 py-2">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} round className="size-14" />
          ))}
        </div>
      ) : list.length < 2 ? (
        <div className="flex flex-wrap items-center gap-3 py-1">
          <p className="m-0 text-body-sm text-fg-secondary">
            {t("dashboard.overview.familyEmpty")}
          </p>
          <Link
            to={paths.family}
            viewTransition
            className="group -my-2 inline-flex min-h-target items-center gap-1 text-body-sm font-medium text-link no-underline hover:underline"
          >
            {t("dashboard.family.add")}
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          <ul
            aria-label={t("dashboard.overview.family")}
            className="dash-scroller -mx-4 my-0 flex list-none scroll-px-4 gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-0"
          >
            {list.map((p) => (
              <li key={p.patient_id} className="shrink-0">
                <Link
                  to={
                    p.relationship === "self"
                      ? paths.profileOf(p.patient_id)
                      : paths.member(p.patient_id)
                  }
                  viewTransition
                  className="dash-press group flex w-28 flex-col items-center gap-2 rounded-2xl px-2 py-3 text-center text-fg no-underline transition-colors duration-150 hover:bg-surface"
                >
                  <PersonAvatar name={p.display_name} src={p.avatar_url} size={56} />
                  <span className="flex w-full flex-col">
                    <span className="truncate text-body-sm font-medium">{p.display_name}</span>
                    <span className="truncate text-caption text-fg-secondary">
                      {t(`profile.relationship.${p.relationship}`)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Link
            to={`${paths.findCare}?mode=booking`}
            viewTransition
            className="group inline-flex min-h-target items-center gap-1 self-start text-body-sm font-medium text-link no-underline hover:underline"
          >
            {t("dashboard.overview.bookForFamily")}
            <ArrowRight
              aria-hidden="true"
              className="size-4 transition-transform duration-150 group-hover:translate-x-0.5"
            />
          </Link>
        </div>
      )}
    </ListSection>
  );
}

/** Small and always there: MediLink is not for emergencies; 912 is one tap. */
function EmergencyCard() {
  const { t } = useTranslation();
  return (
    <section
      aria-labelledby="emergency-card"
      className="flex flex-col gap-1.5 px-5 py-4 sm:px-6 sm:py-5"
    >
      <h2 id="emergency-card" className="m-0 text-body-sm font-semibold text-danger">
        {t("emergency.title")}
      </h2>
      <p className="m-0 text-caption text-pretty text-fg-secondary">{t("emergency.body")}</p>
      <a
        href="tel:912"
        className="-mx-2 inline-flex min-h-target items-center gap-2 self-start rounded-xl px-2 font-semibold text-danger no-underline hover:bg-danger-bg"
      >
        <Phone aria-hidden="true" weight="fill" className="size-5" />
        {t("dashboard.overview.call912")}
      </a>
    </section>
  );
}

export function HomePage() {
  const { t, i18n } = useTranslation();
  const { data: me } = usePatientMe();
  const wide = useMediaQuery(MEDIA.xl);
  const upcoming = useUpcoming();
  const visits = useActiveVisits();
  const stagger = useStaggerOnce(!upcoming.isPending && !visits.isPending);
  if (!me) return null;
  const now = new Date();
  const today = dateFormat(i18n.resolvedLanguage ?? "rw", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Africa/Kigali",
  }).format(now);

  return (
    <div className="flex flex-col gap-6 lg:gap-8">
      <header className="flex flex-col gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="m-0 text-body-sm text-fg-secondary tabular-nums">{today}</p>
          <PageHeading title={t("dashboard.nav.overview")} className="dash-display m-0 text-fg">
            {t(`dashboard.overview.greeting_${partOfDay(now)}`, { name: firstName(me.full_name) })}
          </PageHeading>
        </div>
        <QuickActions />
      </header>

      {!me.email_verified && (
        <p className="m-0 flex items-start gap-3 rounded-2xl bg-attention-bg px-4 py-3 text-body-sm text-attention">
          <EnvelopeSimple aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <span>
            <span className="font-semibold">{t("dashboard.overview.verifyTitle")}</span>
            <span aria-hidden="true"> · </span>
            {t("dashboard.overview.verifyBody", { email: me.email })}
          </span>
        </p>
      )}

      <div className="grid items-start gap-8 xl:grid-cols-12 xl:gap-10">
        <div className={cx("flex min-w-0 flex-col gap-8 xl:col-span-8 xl:gap-10", stagger)}>
          <Hero />
          {!wide && <Attention standalone />}
          <UpcomingCard />
          <FamilyStrip />
          <RecentVisitsCard />
          <MedicinesCard />
        </div>
        <Panel label={t("dashboard.overview.aside")} className="xl:sticky xl:top-20 xl:col-span-4">
          {wide && <Attention />}
          {/* one banner at a time: confirm the email first, then the alerts */}
          {me.email_verified && <PushOffBanner plain />}
          <AtAGlance />
          <RecentActivity />
          <EmergencyCard />
        </Panel>
      </div>
    </div>
  );
}
