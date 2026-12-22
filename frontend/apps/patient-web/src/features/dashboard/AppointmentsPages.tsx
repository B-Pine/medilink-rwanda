import type { Booking } from "@medilink/api-client";
import {
  ArrowSquareOut,
  CalendarBlank,
  CalendarPlus,
  Check,
  Clock,
  NavigationArrow,
} from "@phosphor-icons/react";
import { buttonClassName, cx, Skeleton } from "@medilink/ui";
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
import {
  AppointmentRow,
  canCancel,
  canReschedule,
  changesClosed,
  useClosedReason,
  usePastBookings,
} from "./AppointmentParts";
import { CancelAppointmentDialog, RescheduleDialog } from "./AppointmentDialogs";
import { ComingUpSection } from "./ComingUp";
import { firstName, isCancelled, PageHeader, useFacilityProfile } from "./kit";
import {
  Action,
  CopyButton,
  DateBlock,
  EmptyState,
  ErrorState,
  FilterChips,
  HeroCard,
  KeyValue,
  ListSection,
  MEDIA,
  Panel,
  PersonAvatar,
  ProfileChip,
  RelativeTimeChip,
  Rows,
  RowsSkeleton,
  Segmented,
  StatusBadge,
  Timeline,
  useMediaQuery,
  useStaggerOnce,
  type TimelineState,
} from "./ui";
import { useToast } from "../../layout/Toasts";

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

/** An open section on the page: a heading (and one quiet link), then its content. No card. */
function DetailSection({
  id,
  title,
  action,
  children,
}: {
  id: string;
  title: string;
  action?: { to: string; label: string };
  children: ReactNode;
}) {
  return (
    <ListSection id={id} title={title} action={action} className="gap-3">
      {children}
    </ListSection>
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
 * /dashboard/appointments/:id (upgrade 18 §6.5): an open offer first; then when and where as the
 * page's one raised card (the list row's date block morphs into it); the visit, the facility, what
 * happens next and what to bring as open sections; the booking code and the actions in a soft
 * panel beside (a sticky bar for Reschedule and Cancel on phones).
 */
export function AppointmentDetailPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? "rw";
  const api = useApi();
  const toast = useToast();
  const closedReason = useClosedReason();
  const wide = useMediaQuery(MEDIA.lg);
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
        <div className="grid gap-8 lg:grid-cols-12">
          <Skeleton height="14rem" className="rounded-[1.75rem] lg:col-span-8" />
          <Skeleton height="12rem" className="rounded-[1.75rem] lg:col-span-4" />
        </div>
      </div>
    );
  if (appointment.isError || !b)
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={t("dashboard.appointments.notFound")} back={back} />
        <ErrorState
          message={t("dashboard.appointments.notFoundBody")}
          onRetry={() => void appointment.refetch()}
          pending={appointment.isFetching}
        />
      </div>
    );

  const end = TIMELINE_END[b.status];
  const live = !isCancelled(b) && b.status !== "superseded";
  const closed = changesClosed(b);
  const steps: { key: string; title: string; meta?: string; state: TimelineState }[] = [
    { key: "booked", title: t("dashboard.appointments.steps.booked"), state: "done" },
    {
      key: "day",
      title: t("dashboard.appointments.steps.day"),
      meta: `${day(b.starts_at, lang)} · ${time(b.starts_at, lang)}`,
      state: end === "checkedIn" || end === "missed" ? "done" : end ? "upcoming" : "current",
    },
    ...(end
      ? [
          {
            key: end,
            title: t(`dashboard.appointments.steps.${end}`),
            state: end === "checkedIn" ? ("done" as const) : ("stopped" as const),
          },
        ]
      : []),
  ];
  const deadline =
    b.status === "confirmed"
      ? b.can_change
        ? t("dashboard.appointments.changeUntil", {
            time: `${day(b.change_until, lang, "short")} ${time(b.change_until, lang)}`,
          })
        : t("dashboard.appointments.changeClosed")
      : null;
  const bring = [
    t("dashboard.appointments.bringItems.id"),
    b.cost.insurer_code ? t("dashboard.appointments.bringItems.insurance") : null,
    t("dashboard.appointments.bringItems.code", { code: b.booking_code }),
    t("dashboard.appointments.bringItems.papers"),
  ].filter((item): item is string => Boolean(item));
  // directions only to a place the facility has confirmed (never a guessed pin)
  const directions =
    f?.verified && f.lat != null && f.lng != null ? directionsUrl(f.lat, f.lng) : null;

  const reschedule = canReschedule(b) ? (
    <Action
      variant="primary"
      block
      icon={<CalendarBlank className="size-5" />}
      onClick={() => setDialog("reschedule")}
    >
      {t("dashboard.appointments.reschedule")}
    </Action>
  ) : closed ? (
    <div className="flex flex-col gap-1.5">
      <Action block disabled icon={<CalendarBlank className="size-5" />}>
        {t("dashboard.appointments.reschedule")}
      </Action>
      <p className="m-0 text-caption text-fg-secondary">{closedReason(b)}</p>
    </div>
  ) : null;
  const cancel = canCancel(b) ? (
    <Action block variant="ghost" className="text-danger!" onClick={() => setDialog("cancel")}>
      {t("dashboard.appointments.cancel")}
    </Action>
  ) : null;

  const panel = (
    <Panel className="lg:sticky lg:top-[5.5rem]">
      {/* the code the patient shows at reception */}
      <section
        aria-labelledby="appt-code"
        className="flex flex-col items-start gap-2 px-5 py-5 sm:px-6"
      >
        <h2 id="appt-code" className="dash-overline m-0 text-fg-muted">
          {t("dashboard.appointments.reference")}
        </h2>
        <p className="m-0 font-mono text-[1.5rem] leading-8 font-semibold tracking-[0.12em] text-fg tabular-nums">
          {b.booking_code}
        </p>
        <p className="m-0 text-body-sm text-fg-secondary">{t("dashboard.appointments.showCode")}</p>
        <CopyButton
          value={b.booking_code}
          label={t("dashboard.appointments.copyCode")}
          onCopied={() => toast({ tone: "success", title: t("dashboard.copied") })}
        />
      </section>
      <div className="flex flex-col gap-2 px-5 py-5 sm:px-6">
        {wide && reschedule}
        {directions && (
          <a
            href={directions}
            target="_blank"
            rel="noreferrer"
            className={buttonClassName({
              variant: "secondary",
              fullWidth: true,
              className: "dash-press",
            })}
          >
            <NavigationArrow aria-hidden="true" className="size-5" />
            {t("dashboard.appointments.directions")}
            <ArrowSquareOut aria-hidden="true" className="size-4" />
          </a>
        )}
        {live && (
          <a
            href={api.booking.icsUrl(b.id)}
            download
            className={buttonClassName({
              variant: "secondary",
              fullWidth: true,
              className: "dash-press",
            })}
          >
            <CalendarPlus aria-hidden="true" className="size-5" />
            {t("booking.flow.addToCalendar")}
          </a>
        )}
        {wide && cancel}
      </div>
    </Panel>
  );

  return (
    <div className="flex flex-col gap-6 lg:gap-8">
      <PageHeader
        title={pick(b.service_name_i18n, lang)}
        subtitle={b.facility_name}
        back={back}
        actions={<StatusBadge booking={b} />}
      />

      {/* one grid: phones read offer, when, code, then details; wide screens keep the panel on the right */}
      <div className="grid items-start gap-8 lg:grid-cols-12 lg:gap-10">
        {b.pending_change && (
          <div className="min-w-0 lg:col-span-8 lg:col-start-1">
            <OfferBanner booking={b} />
          </div>
        )}

        {/* when and where: what the patient opens this page for */}
        <div className="min-w-0 lg:col-span-8 lg:col-start-1">
          <HeroCard flush aria-labelledby="appt-when">
            <div className="flex gap-4 p-5 sm:gap-6 sm:p-7">
              <span className="hidden sm:block">
                <DateBlock iso={b.starts_at} size="L" morph decorative />
              </span>
              <span className="sm:hidden">
                <DateBlock iso={b.starts_at} size="M" decorative />
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <h2 id="appt-when" className="dash-h2 m-0 text-fg first-letter:uppercase">
                  {day(b.starts_at, lang)}
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-body font-medium text-fg tabular-nums">
                    {time(b.starts_at, lang)}
                    {b.ends_at ? ` – ${time(b.ends_at, lang)}` : ""}
                  </span>
                  {live && <RelativeTimeChip iso={b.starts_at} />}
                </div>
                <p className="m-0 text-body-sm text-fg-secondary">
                  {[b.facility_name, b.doctor].filter(Boolean).join(" · ")}
                </p>
              </div>
            </div>
            {deadline && (
              <p className="m-0 flex items-center gap-2 border-t border-border px-5 py-3 text-body-sm text-fg-secondary sm:px-7">
                <Clock aria-hidden="true" className="size-4 shrink-0 text-attention" />
                {deadline}
              </p>
            )}
          </HeroCard>
        </div>

        <div
          className={cx(
            "min-w-0 lg:col-span-4 lg:col-start-9 lg:row-start-1 lg:self-stretch",
            b.pending_change ? "lg:row-span-3" : "lg:row-span-2",
          )}
        >
          {panel}
        </div>

        <div className="flex min-w-0 flex-col gap-8 lg:col-span-8 lg:col-start-1 lg:gap-10">
          <DetailSection id="appt-info" title={t("dashboard.appointments.info")}>
            <KeyValue
              items={[
                {
                  label: t("dashboard.appointments.patient"),
                  value: <ProfileChip name={b.patient_display_name} />,
                },
                ...(b.doctor
                  ? [{ label: t("dashboard.appointments.doctor"), value: b.doctor }]
                  : []),
                ...(b.service_point
                  ? [{ label: t("dashboard.appointments.room"), value: b.service_point }]
                  : []),
                ...(b.symptoms.length
                  ? [
                      {
                        label: t("dashboard.appointments.reason"),
                        wide: true,
                        value: (
                          <ul className="m-0 mt-1 flex list-none flex-wrap gap-2 p-0">
                            {b.symptoms.map((symptom) => (
                              <li
                                key={symptom.code}
                                className="rounded-full bg-surface px-3 py-1 text-body-sm text-fg-secondary shadow-soft"
                              >
                                {symptom.label}
                              </li>
                            ))}
                          </ul>
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          </DetailSection>

          <DetailSection
            id="appt-facility"
            title={t("dashboard.appointments.facility")}
            action={{
              to: paths.facility(b.facility_slug),
              label: t("dashboard.appointments.facilityPage"),
            }}
          >
            {facility.isPending ? (
              <Skeleton height="3.5rem" className="rounded-xl" />
            ) : (
              <KeyValue
                items={[
                  {
                    label: f?.name ?? b.facility_name,
                    value: f
                      ? [f.address, f.sector, f.district].filter(Boolean).join(", ") ||
                        b.facility_name
                      : b.facility_name,
                  },
                  ...(todayHours
                    ? [
                        {
                          label: t("dashboard.appointments.hoursToday"),
                          value: (
                            <span className="tabular-nums">
                              {todayHours[1]} – {todayHours[2]}
                            </span>
                          ),
                        },
                      ]
                    : []),
                  ...(f?.phone
                    ? [
                        {
                          label: t("dashboard.appointments.phone"),
                          value: (
                            <a href={`tel:${f.phone}`} className="text-link tabular-nums">
                              {f.phone}
                            </a>
                          ),
                        },
                      ]
                    : []),
                ]}
              />
            )}
          </DetailSection>

          <div className="grid gap-8 md:grid-cols-2">
            <DetailSection id="appt-timeline" title={t("dashboard.appointments.timeline")}>
              <Timeline steps={steps} label={t("dashboard.appointments.timeline")} />
            </DetailSection>
            <DetailSection id="appt-bring" title={t("dashboard.appointments.bring")}>
              <ul className="m-0 flex list-none flex-col gap-3 p-0 text-body-sm text-fg-secondary">
                {bring.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand" />
                    {item}
                  </li>
                ))}
              </ul>
            </DetailSection>
          </div>
        </div>
      </div>

      {/* phones and tablets: the two changes people come for stay in reach */}
      {!wide && (reschedule || cancel) && (
        <div className="sticky bottom-16 z-10 -mx-4 flex flex-col gap-2 bg-page/95 px-4 py-3 shadow-soft backdrop-blur-sm sm:-mx-6 sm:px-6 md:bottom-0">
          {reschedule}
          {cancel}
        </div>
      )}

      {dialog === "cancel" && (
        <CancelAppointmentDialog booking={b} onClose={() => setDialog(null)} />
      )}
      {dialog === "reschedule" && <RescheduleDialog booking={b} onClose={() => setDialog(null)} />}
    </div>
  );
}
