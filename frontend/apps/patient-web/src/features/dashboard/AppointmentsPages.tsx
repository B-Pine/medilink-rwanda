import type { Booking } from "@medilink/api-client";
import {
  ArrowSquareOut,
  CalendarBlank,
  CalendarPlus,
  Check,
  CheckCircle,
  Clock,
  IdentificationBadge,
  MapPin,
  NavigationArrow,
  Phone,
  Stethoscope,
  Ticket,
  type Icon,
} from "@phosphor-icons/react";
import { Button, buttonClassName, cx, Skeleton } from "@medilink/ui";
import { formatDate, kigaliDate } from "@medilink/ui/i18n";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";

import { paths } from "../../app/paths";
import { useApi } from "../../app/services";
import { bookingsKey } from "../booking/BookPage";
import { day, directionsUrl, pick, time } from "../booking/discovery";
import { CalendarFeedCard, OfferBanner } from "../booking/Offer";
import { useUpcoming } from "../booking/Upcoming";
import { useProfiles } from "../profile/ProfileLayout";
import { AppointmentRow, canCancel, canReschedule, usePastBookings } from "./AppointmentParts";
import { CancelAppointmentDialog, RescheduleDialog } from "./AppointmentDialogs";
import { ComingUpSection } from "./ComingUp";
import {
  AppointmentBadge,
  DateBlock,
  ErrorBlock,
  firstName,
  isCancelled,
  PageHeader,
  panelClass,
  useFacilityProfile,
} from "./kit";
import {
  Action,
  EmptyState,
  ErrorState,
  FilterChips,
  MEDIA,
  Panel,
  PersonAvatar,
  Rows,
  RowsSkeleton,
  Segmented,
  useMediaQuery,
  useStaggerOnce,
} from "./ui";

export {
  AppointmentMenu,
  AppointmentRow,
  canCancel,
  canReschedule,
  usePastBookings,
} from "./AppointmentParts";
export { CancelAppointmentDialog, RescheduleDialog } from "./AppointmentDialogs";

type Tab = "upcoming" | "past" | "cancelled";

// ---- list page -------------------------------------------------------------------------------

interface MonthGroup {
  key: string;
  label: string;
  rows: Booking[];
}

/** Rows under a heading per month ("November 2026"), keeping the list's order. */
function useByMonth(rows: Booking[]): MonthGroup[] {
  const { i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? "rw";
  const groups: MonthGroup[] = [];
  for (const booking of rows) {
    const key = kigaliDate(new Date(booking.starts_at)).slice(0, 7);
    let group = groups.find((g) => g.key === key);
    if (!group) {
      group = {
        key,
        label: formatDate(booking.starts_at, lang, { month: "long", year: "numeric" }),
        rows: [],
      };
      groups.push(group);
    }
    group.rows.push(booking);
  }
  return groups;
}

/** Rows shown before "Show more" (a button, never an endless scroll). */
const PAGE = 20;

/**
 * My appointments (upgrade 18 §6.4): Upcoming, Past and Cancelled; whose, when the account cares
 * for others; open rows under a sticky month line. From 1280 px the dates the clinic planned and
 * the calendar link sit in one soft panel beside the list.
 */
export function AppointmentsPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>("upcoming");
  const [who, setWho] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const wide = useMediaQuery(MEDIA.xl);
  const upcoming = useUpcoming();
  const past = usePastBookings(tab !== "upcoming");
  const profiles = useProfiles();
  const people = profiles.data?.results ?? [];
  const showWho = people.length > 1;

  const upcomingRows = (upcoming.data?.results ?? []).filter(
    (b) => !isCancelled(b) && b.status !== "superseded",
  );
  const pastRows = (past.data?.results ?? []).filter(
    (b) => !isCancelled(b) && b.status !== "superseded",
  );
  const seen = new Set<string>();
  const cancelledRows = [...(upcoming.data?.results ?? []), ...(past.data?.results ?? [])]
    .filter((b) => isCancelled(b) && !seen.has(b.id) && seen.add(b.id))
    .sort((a, b) => b.starts_at.localeCompare(a.starts_at));

  const all = tab === "upcoming" ? upcomingRows : tab === "past" ? pastRows : cancelledRows;
  const rows = who ? all.filter((b) => b.patient_id === who) : all;
  const months = useByMonth(rows.slice(0, limit));
  // Cancelled ones can be in either list, so that view waits for both
  const sources = tab === "upcoming" ? [upcoming] : tab === "past" ? [past] : [upcoming, past];
  const loading = sources.some((source) => source.isPending);
  const failed = sources.some((source) => source.isError);
  const stagger = useStaggerOnce(!loading);
  const changeTab = (next: Tab) => {
    setTab(next);
    setLimit(PAGE);
  };

  const side = (
    <>
      <ComingUpSection plain />
      <CalendarFeedCard plain />
    </>
  );

  return (
    <div className="flex flex-col gap-6 lg:gap-8">
      <PageHeader
        title={t("dashboard.appointments.title")}
        subtitle={t("dashboard.appointments.subtitle")}
        actions={
          <Link
            to={`${paths.findCare}?mode=booking`}
            viewTransition
            className={buttonClassName({ className: "dash-press" })}
          >
            <CalendarPlus aria-hidden="true" className="size-5" />
            {t("dashboard.overview.actions.book")}
          </Link>
        }
      />
      <div className="grid items-start gap-8 xl:grid-cols-12 xl:gap-10">
        <div className="flex min-w-0 flex-col gap-5 xl:col-span-8">
          <div className="flex flex-col items-start gap-3">
            <Segmented
              label={t("dashboard.appointments.views")}
              value={tab}
              onChange={changeTab}
              options={[
                {
                  value: "upcoming",
                  label: t("dashboard.appointments.tabs.upcoming"),
                  count: upcoming.data ? upcomingRows.length : undefined,
                },
                { value: "past", label: t("dashboard.appointments.tabs.past") },
                { value: "cancelled", label: t("dashboard.appointments.tabs.cancelled") },
              ]}
            />
            {showWho && (
              <FilterChips
                label={t("dashboard.appointments.whose")}
                value={who}
                onChange={(next) => {
                  setWho(next);
                  setLimit(PAGE);
                }}
                options={[
                  { value: "", label: t("dashboard.appointments.everyone") },
                  ...people.map((p) => ({
                    value: p.patient_id,
                    label: firstName(p.display_name),
                    leading: <PersonAvatar name={p.display_name} src={p.avatar_url} size={24} />,
                  })),
                ]}
              />
            )}
          </div>
          <div aria-live="polite" className="flex flex-col gap-6">
            {loading ? (
              <RowsSkeleton open rows={4} />
            ) : failed ? (
              <ErrorState
                message={t("dashboard.appointments.failed")}
                onRetry={() => {
                  void upcoming.refetch();
                  if (tab !== "upcoming") void past.refetch();
                }}
              />
            ) : rows.length ? (
              <div className={cx("flex flex-col gap-6", stagger)}>
                {months.map((month) => (
                  <section key={month.key} aria-labelledby={`month-${month.key}`}>
                    {/* the month stays in view while its rows scroll under it */}
                    <h2
                      id={`month-${month.key}`}
                      className="dash-sticky-month dash-overline m-0 -mx-3 flex items-center gap-2 bg-page px-3 py-2 text-fg-muted"
                    >
                      {month.label}
                      <span aria-hidden="true" className="tabular-nums">
                        · {month.rows.length}
                      </span>
                    </h2>
                    <Rows open label={month.label}>
                      {month.rows.map((b) => (
                        <AppointmentRow key={b.id} booking={b} showWho={showWho} />
                      ))}
                    </Rows>
                  </section>
                ))}
                {rows.length > limit && (
                  <Action
                    variant="secondary"
                    className="self-center"
                    onClick={() => setLimit((current) => current + PAGE)}
                  >
                    {t("dashboard.appointments.showMore")}
                  </Action>
                )}
              </div>
            ) : (
              <EmptyState
                icon={CalendarBlank}
                headingLevel={2}
                title={t(`dashboard.appointments.empty.${tab}`)}
                body={t(`dashboard.appointments.emptyBodies.${tab}`)}
                action={
                  tab === "upcoming" ? (
                    <Link
                      to={`${paths.findCare}?mode=booking`}
                      viewTransition
                      className={buttonClassName({
                        variant: "secondary",
                        className: "dash-press",
                      })}
                    >
                      {t("dashboard.overview.actions.book")}
                    </Link>
                  ) : undefined
                }
              />
            )}
          </div>
          {/* narrower screens: the planned dates and the calendar link follow the upcoming list */}
          {!wide && tab === "upcoming" && <Panel>{side}</Panel>}
        </div>
        {wide && <Panel className="xl:sticky xl:top-20 xl:col-span-4">{side}</Panel>}
      </div>
    </div>
  );
}

// ---- detail page -----------------------------------------------------------------------------

/** One fact tile: icon tile and caption over the value (same tile as the facility page). */
function Fact({
  icon: FactIcon,
  label,
  children,
}: {
  icon: Icon;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1 bg-surface px-5 py-4">
      <dt className="flex flex-col gap-2 text-caption font-semibold text-fg-muted">
        <span
          aria-hidden="true"
          className="grid size-8 place-items-center rounded-lg bg-brand-subtle text-brand"
        >
          <FactIcon weight="duotone" className="size-[1.125rem]" />
        </span>
        {label}
      </dt>
      <dd className="m-0 min-w-0 font-semibold break-words text-fg">{children}</dd>
    </div>
  );
}

/** A card with a title row, then its body flush to the edges (fact grids, lists). */
function DetailCard({
  id,
  title,
  action,
  children,
}: {
  id: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={cx(panelClass, "overflow-hidden")}>
      <div className="flex min-h-14 items-center justify-between gap-3 border-b border-border px-5">
        <h2 id={id} className="m-0 font-heading text-body font-bold tracking-tight text-fg">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const TIMELINE_END: Partial<Record<Booking["status"], string>> = {
  checked_in: "checkedIn",
  cancelled: "cancelled",
  late_cancelled: "cancelled",
  no_show: "missed",
  superseded: "rescheduled",
};

/**
 * /dashboard/appointments/:id (upgrade 12 §6, redesign 2026-11-02): when and where first (date
 * tile, time, place, the change deadline), then the facts, the facility, what happened so far and
 * what to bring; the booking code on a ticket and the actions beside.
 */
export function AppointmentDetailPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? "rw";
  const api = useApi();
  const { bookingId = "" } = useParams();
  const [dialog, setDialog] = useState<"cancel" | "reschedule" | null>(null);
  const appointment = useQuery({
    queryKey: [...bookingsKey, "detail", bookingId],
    queryFn: () => api.booking.booking(bookingId),
  });
  const b = appointment.data;
  const facility = useFacilityProfile(b?.facility_slug);
  const f = facility.data;
  const todayHours = f?.hours.find(([date]) => date === kigaliDate());
  const back = { to: paths.appointments, label: t("dashboard.appointments.back") };

  if (appointment.isPending)
    return (
      <div className="flex flex-col gap-6">
        <Skeleton height="2.5rem" width="50%" />
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <Skeleton height="16rem" className="rounded-2xl" />
          <Skeleton height="12rem" className="rounded-2xl" />
        </div>
      </div>
    );
  if (appointment.isError || !b)
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={t("dashboard.appointments.notFound")} back={back} />
        <ErrorBlock
          message={t("dashboard.appointments.notFoundBody")}
          onRetry={() => void appointment.refetch()}
        />
      </div>
    );

  const end = TIMELINE_END[b.status];
  const steps = [
    { key: "booked", done: true },
    { key: "day", done: end === "checkedIn" || end === "missed", date: b.starts_at },
    ...(end ? [{ key: end, done: true }] : []),
  ];
  const live = !isCancelled(b) && b.status !== "superseded";
  const deadline =
    b.status === "confirmed"
      ? b.can_change
        ? t("dashboard.appointments.changeUntil", {
            time: `${day(b.change_until, lang, "short")} ${time(b.change_until, lang)}`,
          })
        : t("dashboard.appointments.changeClosed")
      : t(`dashboard.status.${b.status === "superseded" ? "rescheduled" : b.status}`);
  const bring = [
    t("dashboard.appointments.bringItems.id"),
    b.cost.insurer_code ? t("dashboard.appointments.bringItems.insurance") : null,
    t("dashboard.appointments.bringItems.code", { code: b.booking_code }),
    t("dashboard.appointments.bringItems.papers"),
  ].filter((item): item is string => Boolean(item));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={pick(b.service_name_i18n, lang)}
        subtitle={b.facility_name}
        back={back}
        actions={<AppointmentBadge booking={b} />}
      />
      {b.pending_change && <OfferBanner booking={b} />}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-6">
          {/* when and where: what the patient opens this page for */}
          <section
            aria-labelledby="appt-when"
            className={cx(panelClass, "overflow-hidden shadow-card")}
          >
            <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-6">
              <DateBlock iso={b.starts_at} size="lg" />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <h2
                  id="appt-when"
                  className="m-0 font-heading text-h2 font-bold text-fg first-letter:uppercase"
                >
                  {day(b.starts_at, lang)}
                </h2>
                <p className="m-0 inline-flex items-center gap-2 self-start rounded-full bg-attention-bg px-3 py-1 font-semibold text-attention tabular-nums">
                  <Clock aria-hidden="true" weight="bold" className="size-4" />
                  {time(b.starts_at, lang)}
                  {b.ends_at ? ` – ${time(b.ends_at, lang)}` : ""}
                </p>
                <p className="m-0 flex flex-wrap items-center gap-x-4 gap-y-1 text-body-sm text-fg-secondary">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin aria-hidden="true" className="size-4 text-fg-muted" />
                    {b.facility_name}
                  </span>
                  {b.doctor && (
                    <span className="inline-flex items-center gap-1.5">
                      <Stethoscope aria-hidden="true" className="size-4 text-fg-muted" />
                      {b.doctor}
                    </span>
                  )}
                </p>
              </div>
            </div>
            <p className="m-0 border-t border-border bg-subtle/60 px-5 py-3 text-body-sm text-fg-secondary sm:px-6">
              {deadline}
            </p>
          </section>

          <DetailCard id="appt-info" title={t("dashboard.appointments.info")}>
            <dl className="m-0 grid gap-px bg-border sm:grid-cols-2">
              <Fact icon={IdentificationBadge} label={t("dashboard.appointments.patient")}>
                {b.patient_display_name}
              </Fact>
              {b.doctor && (
                <Fact icon={Stethoscope} label={t("dashboard.appointments.doctor")}>
                  {b.doctor}
                </Fact>
              )}
              {b.service_point && (
                <Fact icon={MapPin} label={t("dashboard.appointments.room")}>
                  {b.service_point}
                </Fact>
              )}
              <Fact icon={Ticket} label={t("dashboard.appointments.reference")}>
                <span className="font-mono tracking-wider">{b.booking_code}</span>
              </Fact>
            </dl>
            {b.symptoms.length > 0 && (
              <div className="border-t border-border px-5 py-4">
                <p className="m-0 mb-2 text-caption font-semibold text-fg-muted">
                  {t("dashboard.appointments.reason")}
                </p>
                <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
                  {b.symptoms.map((s) => (
                    <li
                      key={s.code}
                      className="rounded-full bg-subtle px-3 py-1 text-body-sm font-semibold text-fg-secondary"
                    >
                      {s.label}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </DetailCard>

          <DetailCard
            id="appt-facility"
            title={t("dashboard.appointments.facility")}
            action={
              <Link
                to={paths.facility(b.facility_slug)}
                className="text-body-sm font-semibold text-link no-underline hover:underline"
              >
                {t("dashboard.appointments.facilityPage")}
              </Link>
            }
          >
            {facility.isPending ? (
              <div className="p-5">
                <Skeleton height="4rem" />
              </div>
            ) : f ? (
              <dl className="m-0 grid gap-px bg-border sm:grid-cols-2">
                <Fact icon={MapPin} label={f.name}>
                  <span className="font-normal text-fg-secondary">
                    {[f.address, f.sector, f.district].filter(Boolean).join(", ")}
                  </span>
                </Fact>
                {todayHours && (
                  <Fact icon={Clock} label={t("dashboard.appointments.hoursToday")}>
                    <span className="tabular-nums">
                      {todayHours[1]} – {todayHours[2]}
                    </span>
                  </Fact>
                )}
                {f.phone && (
                  <Fact icon={Phone} label={t("dashboard.appointments.phone")}>
                    <a href={`tel:${f.phone}`} className="text-link tabular-nums">
                      {f.phone}
                    </a>
                  </Fact>
                )}
              </dl>
            ) : (
              <p className="m-0 p-5 text-fg-secondary">{b.facility_name}</p>
            )}
          </DetailCard>

          <div className="grid gap-6 md:grid-cols-2">
            <DetailCard id="appt-timeline" title={t("dashboard.appointments.timeline")}>
              <ol className="m-0 flex list-none flex-col p-5">
                {steps.map((step, index) => (
                  <li key={step.key} className="relative flex gap-3 pb-5 last:pb-0">
                    {index < steps.length - 1 && (
                      <span
                        aria-hidden="true"
                        className={cx(
                          "absolute top-6 left-[0.6875rem] h-[calc(100%-1rem)] w-px",
                          step.done ? "bg-primary" : "bg-border",
                        )}
                      />
                    )}
                    <span
                      aria-hidden="true"
                      className={cx(
                        "relative grid size-6 shrink-0 place-items-center rounded-full border-2",
                        step.done
                          ? "border-primary bg-primary text-on-primary"
                          : "border-border bg-surface",
                      )}
                    >
                      {step.done && <Check weight="bold" className="size-3.5" />}
                    </span>
                    <span className="flex flex-col">
                      <span className="font-semibold">
                        {t(`dashboard.appointments.steps.${step.key}`)}
                      </span>
                      {"date" in step && step.date && (
                        <span className="text-body-sm text-fg-secondary tabular-nums">
                          {day(step.date, lang)} · {time(step.date, lang)}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ol>
            </DetailCard>

            <DetailCard id="appt-bring" title={t("dashboard.appointments.bring")}>
              <ul className="m-0 flex list-none flex-col gap-3 p-5 text-body-sm text-fg-secondary">
                {bring.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <CheckCircle
                      aria-hidden="true"
                      weight="fill"
                      className="mt-0.5 size-4 shrink-0 text-primary"
                    />
                    {item}
                  </li>
                ))}
              </ul>
            </DetailCard>
          </div>
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-24">
          {/* the code the patient shows at reception, on the same ticket shape as queue tickets */}
          <div className="ml-ticket-stub flex flex-col items-center gap-1.5 rounded-2xl border border-brand/30 bg-brand-subtle px-5 py-6 text-center">
            <span className="text-caption font-semibold tracking-[0.14em] text-on-brand-subtle uppercase">
              {t("dashboard.appointments.reference")}
            </span>
            <span className="font-mono text-h1 font-bold tracking-[0.2em] text-fg tabular-nums">
              {b.booking_code}
            </span>
            <span className="text-body-sm text-fg-secondary">
              {t("dashboard.appointments.showCode")}
            </span>
          </div>

          <div className={cx(panelClass, "flex flex-col gap-2.5 p-4")}>
            {canReschedule(b) && (
              <Button fullWidth onClick={() => setDialog("reschedule")}>
                <CalendarBlank aria-hidden="true" className="size-4" />
                {t("dashboard.appointments.reschedule")}
              </Button>
            )}
            {f?.lat != null && f.lng != null ? (
              <a
                href={directionsUrl(f.lat, f.lng)}
                target="_blank"
                rel="noreferrer"
                className={buttonClassName({ variant: "secondary", fullWidth: true })}
              >
                <NavigationArrow aria-hidden="true" className="size-4" />
                {t("dashboard.appointments.directions")}
                <ArrowSquareOut aria-hidden="true" className="size-4" />
              </a>
            ) : null}
            {live && (
              <a
                href={api.booking.icsUrl(b.id)}
                download
                className={buttonClassName({ variant: "secondary", fullWidth: true })}
              >
                <CalendarPlus aria-hidden="true" className="size-4" />
                {t("booking.flow.addToCalendar")}
              </a>
            )}
            {canCancel(b) && (
              <Button
                variant="ghost"
                fullWidth
                onClick={() => setDialog("cancel")}
                className="text-danger"
              >
                {t("dashboard.appointments.cancel")}
              </Button>
            )}
          </div>
        </aside>
      </div>

      {dialog === "cancel" && (
        <CancelAppointmentDialog booking={b} onClose={() => setDialog(null)} />
      )}
      {dialog === "reschedule" && <RescheduleDialog booking={b} onClose={() => setDialog(null)} />}
    </div>
  );
}
