import type { PatientVisit } from "@medilink/api-client";
import {
  ArrowsClockwise,
  CalendarBlank,
  CalendarPlus,
  MapPin,
  Phone,
  Plus,
} from "@phosphor-icons/react";
import { AdaptiveSheet, cx, Skeleton } from "@medilink/ui";
import { formatDate, formatTime } from "@medilink/ui/i18n";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { paths } from "../../../app/paths";
import { useApi } from "../../../app/services";
import { useToast } from "../../../layout/Toasts";
import {
  Action,
  Card,
  CardHeader,
  CopyButton,
  DateBlock,
  EmptyState,
  ErrorState,
  FilterChips,
  HeroCard,
  HoldBar,
  KeyValue,
  LiveIndicator,
  NumberRoll,
  OfflineBanner,
  Overline,
  PersonAvatar,
  ProfileChip,
  RelativeTimeChip,
  Row,
  Rows,
  RowsSkeleton,
  Segmented,
  StateBadge,
  StatusBadge,
  TicketPass,
  Timeline,
  TimeChips,
  WeekStrip,
  type AppointmentState,
} from "../ui";

/*
 * Mock builds only (upgrade 18 §3): every dashboard component in every state, on one page, for
 * review and screenshots. Registered only when VITE_USE_MOCKS is true, so production builds do not
 * contain it. Entities come from the mock API; times are built around now.
 */

const STATES: AppointmentState[] = [
  "confirmed",
  "answer",
  "checked_in",
  "rescheduled",
  "no_show",
  "cancelled",
  "late_cancelled",
];

const PEOPLE = [
  "Mukamana Jeanne",
  "Keza Uwase",
  "Mukarugwiza Anne",
  "Habimana Eric",
  "Uwase Aline",
];

const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

function Block({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4 border-t border-border pt-8">
      <h2 id={id} className="dash-h2 m-0 text-fg">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Specimen({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("flex flex-col gap-2", className)}>
      <Overline>{label}</Overline>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

/** Builds the next seven Kigali dates and a few free times for the time pickers. */
function useSampleWeek() {
  const [sample] = useState(() => {
    const days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(Date.now() + (index + 1) * 86_400_000);
      return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kigali" }).format(date);
    });
    const slots = [
      "08:30",
      "09:15",
      "10:00",
      "11:45",
      "13:30",
      "14:15",
      "16:00",
      "17:30",
      "18:15",
    ].map((time, index) => ({ id: `slot-${index}`, starts_at: `${days[1]}T${time}:00+02:00` }));
    return {
      days: days.map((date, index) => ({
        date,
        free: index === 3 || index === 6 ? 0 : 5 - (index % 3),
      })),
      slots,
    };
  });
  return sample;
}

export function StatesPage() {
  const { t, i18n } = useTranslation();
  const api = useApi();
  const toast = useToast();
  const bookings = useQuery({
    queryKey: ["booking", "mine", "upcoming"],
    queryFn: () => api.booking.bookings("upcoming"),
  });
  const visits = useQuery({
    queryKey: ["dev", "visits"],
    queryFn: () => api.queue.patientVisits(),
  });
  const lang = i18n.resolvedLanguage ?? "rw";
  const sample = useSampleWeek();
  const [segment, setSegment] = useState<"upcoming" | "past" | "cancelled">("upcoming");
  const [person, setPerson] = useState("all");
  const [day, setDay] = useState<string | null>(sample.days[1]!.date);
  const [selected, setSelected] = useState<string | null>("slot-2");
  const [count, setCount] = useState(7);
  const [sheet, setSheet] = useState<null | "dialog" | "side">(null);

  const visit: PatientVisit | undefined = visits.data?.results[0];
  const called: PatientVisit | undefined = visit && {
    ...visit,
    state: "called",
    service_point: visit.service_point ?? t("dashboard.dev.sample.room"),
    ahead: 0,
  };
  const booking = bookings.data?.results?.[0];
  const when = (minutes: number) =>
    `${formatDate(inMinutes(minutes), lang)} · ${formatTime(inMinutes(minutes), lang)}`;

  return (
    <div className="mx-auto flex w-full max-w-[75rem] flex-col gap-8 pb-16">
      <header className="flex flex-col gap-1">
        <Overline>{t("dashboard.dev.overline")}</Overline>
        <h1 className="dash-display m-0 text-fg">{t("dashboard.dev.title")}</h1>
        <p className="m-0 max-w-2xl text-fg-secondary">{t("dashboard.dev.body")}</p>
      </header>

      <Block id="dev-buttons" title={t("dashboard.dev.sections.buttons")}>
        {(["primary", "secondary", "ghost", "danger"] as const).map((variant) => (
          <Specimen key={variant} label={t(`dashboard.dev.variants.${variant}`)}>
            <Action variant={variant} size="lg" icon={<CalendarPlus className="size-5" />}>
              {t("dashboard.dev.sample.book")}
            </Action>
            <Action variant={variant}>{t("dashboard.dev.sample.book")}</Action>
            <Action variant={variant} size="sm">
              {t("dashboard.dev.sample.book")}
            </Action>
            <Action variant={variant} pending icon={<CalendarPlus className="size-5" />}>
              {t("dashboard.dev.sample.book")}
            </Action>
            <Action variant={variant} pending>
              {t("dashboard.dev.sample.book")}
            </Action>
            <Action variant={variant} disabled>
              {t("dashboard.dev.sample.book")}
            </Action>
            <Action variant={variant} className="outline-2 outline-offset-2 outline-focus">
              {t("dashboard.dev.states.focus")}
            </Action>
          </Specimen>
        ))}
        <p className="m-0 text-body-sm text-fg-muted">{t("dashboard.dev.notes.buttons")}</p>
      </Block>

      <Block id="dev-dates" title={t("dashboard.dev.sections.dates")}>
        <Specimen label={t("dashboard.dev.states.today")}>
          <DateBlock iso={inMinutes(30)} size="S" />
          <DateBlock iso={inMinutes(30)} size="M" />
          <DateBlock iso={inMinutes(30)} size="L" />
        </Specimen>
        <Specimen label={t("dashboard.dev.states.later")}>
          <DateBlock iso={inMinutes(60 * 24 * 9)} size="S" />
          <DateBlock iso={inMinutes(60 * 24 * 9)} size="M" />
          <DateBlock iso={inMinutes(60 * 24 * 9)} size="L" />
        </Specimen>
        <Specimen label={t("dashboard.dev.sections.relative")}>
          <RelativeTimeChip iso={inMinutes(3)} />
          <RelativeTimeChip iso={inMinutes(25)} />
          <RelativeTimeChip iso={inMinutes(180)} />
          <RelativeTimeChip iso={inMinutes(60 * 24 + 10)} />
          <RelativeTimeChip iso={inMinutes(60 * 24 * 4)} />
        </Specimen>
      </Block>

      <Block id="dev-status" title={t("dashboard.dev.sections.status")}>
        <Specimen label={t("dashboard.dev.sections.status")}>
          {STATES.map((state) => (
            <StateBadge key={state} state={state} />
          ))}
        </Specimen>
        <Specimen label={t("dashboard.dev.sections.live")}>
          <LiveIndicator status="live" updatedAt={inMinutes(0)} />
          <LiveIndicator status="reconnecting" />
          <LiveIndicator status="offline" updatedAt={inMinutes(-6)} />
        </Specimen>
      </Block>

      <Block id="dev-people" title={t("dashboard.dev.sections.people")}>
        {([24, 32, 40] as const).map((size) => (
          <Specimen key={size} label={t("dashboard.dev.px", { size })}>
            {PEOPLE.map((name) => (
              <PersonAvatar key={name} name={name} size={size} />
            ))}
          </Specimen>
        ))}
        <Specimen label={t("dashboard.dev.sections.profileChip")}>
          {PEOPLE.slice(0, 3).map((name) => (
            <ProfileChip key={name} name={name} />
          ))}
        </Specimen>
      </Block>

      <Block id="dev-cards" title={t("dashboard.dev.sections.cards")}>
        <div className="grid gap-6 lg:grid-cols-12">
          <HeroCard className="lg:col-span-8">
            {booking ? (
              <div className="flex gap-5">
                <DateBlock iso={booking.starts_at} size="L" />
                <div className="flex min-w-0 flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge booking={booking} />
                    <RelativeTimeChip iso={booking.starts_at} />
                  </div>
                  <p className="dash-h2 m-0 text-fg">{booking.service_name_i18n.en}</p>
                  <p className="m-0 text-fg-secondary">{booking.facility_name}</p>
                </div>
              </div>
            ) : (
              <Skeleton className="h-24 w-full rounded-2xl" />
            )}
          </HeroCard>
          <Card className="lg:col-span-4">
            <CardHeader
              id="dev-card-title"
              title={t("dashboard.dev.sample.cardTitle")}
              action={{ to: paths.appointments, label: t("dashboard.viewAll") }}
            />
            <KeyValue
              columns={1}
              className="mt-4"
              items={[
                {
                  label: t("dashboard.appointments.date"),
                  value: formatDate(inMinutes(0), lang, {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                  }),
                },
                {
                  label: t("dashboard.appointments.reference"),
                  value: (
                    <span className="font-mono tabular-nums">{booking?.booking_code ?? "—"}</span>
                  ),
                },
              ]}
            />
          </Card>
        </div>
      </Block>

      <Block id="dev-rows" title={t("dashboard.dev.sections.rows")}>
        <div className="grid items-start gap-6 lg:grid-cols-2">
          {bookings.data ? (
            <Rows label={t("dashboard.appointments.title")}>
              {bookings.data.results.slice(0, 4).map((item) => (
                <Row
                  key={item.id}
                  to={paths.appointment(item.id)}
                  morph
                  leading={<DateBlock iso={item.starts_at} size="S" decorative />}
                  title={item.service_name_i18n.en}
                  meta={item.facility_name}
                  trailing={
                    <>
                      <ProfileChip name={item.patient_display_name} />
                      <StatusBadge booking={item} />
                    </>
                  }
                />
              ))}
            </Rows>
          ) : (
            <RowsSkeleton rows={4} />
          )}
          <RowsSkeleton rows={4} />
        </div>
      </Block>

      <Block id="dev-controls" title={t("dashboard.dev.sections.controls")}>
        <Segmented
          label={t("dashboard.appointments.views")}
          value={segment}
          onChange={setSegment}
          options={[
            { value: "upcoming", label: t("dashboard.appointments.tabs.upcoming"), count: 3 },
            { value: "past", label: t("dashboard.appointments.tabs.past") },
            { value: "cancelled", label: t("dashboard.appointments.tabs.cancelled") },
          ]}
        />
        <FilterChips
          label={t("dashboard.dev.sections.profileChip")}
          value={person}
          onChange={setPerson}
          options={[
            { value: "all", label: t("dashboard.dev.sample.everyone") },
            ...PEOPLE.slice(0, 2).map((name) => ({
              value: name,
              label: name,
              leading: <PersonAvatar name={name} size={24} />,
            })),
          ]}
        />
      </Block>

      <Block id="dev-time" title={t("dashboard.dev.sections.time")}>
        <Card className="flex max-w-xl flex-col gap-5">
          <WeekStrip
            label={t("dashboard.reschedule.days")}
            days={sample.days}
            value={day}
            onChange={setDay}
            onPrev={() => undefined}
            onNext={() => undefined}
            prevDisabled
          />
          <TimeChips
            slots={sample.slots}
            selectedId={selected}
            holdingId="slot-4"
            takenIds={new Set(["slot-6"])}
            onSelect={(slot) => setSelected(slot.id)}
          />
          <HoldBar
            expiresAt={inMinutes(4.5)}
            text={(time) => t("booking.flow.holding", { time })}
          />
          <HoldBar
            expiresAt={inMinutes(0.75)}
            text={(time) => t("booking.flow.holding", { time })}
          />
        </Card>
      </Block>

      <Block id="dev-ticket" title={t("dashboard.dev.sections.ticket")}>
        {visit && called ? (
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <TicketPass visit={visit} live="live" showWhose />
            <TicketPass
              visit={called}
              headline={t("tracker.calledTo", { room: called.service_point })}
            />
            <TicketPass visit={visit} compact live="reconnecting" />
            <TicketPass
              visit={{
                ...visit,
                estimate: { min: null, max: null, status: null, until: null },
                leave_by: null,
              }}
              compact
              live="offline"
            />
          </div>
        ) : (
          <Skeleton className="h-64 w-full max-w-md rounded-3xl" />
        )}
        <Specimen label={t("dashboard.dev.sections.numbers")}>
          <span className="font-heading text-h1 font-semibold">
            <NumberRoll value={count} />
          </span>
          <Action
            size="sm"
            icon={<Plus className="size-5" />}
            onClick={() => setCount((value) => value + 1)}
          >
            {t("dashboard.dev.sample.increase")}
          </Action>
          <Action
            size="sm"
            icon={<ArrowsClockwise className="size-5" />}
            onClick={() => setCount((value) => Math.max(0, value - 1))}
          >
            {t("dashboard.dev.sample.decrease")}
          </Action>
        </Specimen>
      </Block>

      <Block id="dev-timeline" title={t("dashboard.dev.sections.timeline")}>
        <Card className="max-w-md">
          <Timeline
            steps={[
              {
                key: "booked",
                title: t("dashboard.appointments.steps.booked"),
                meta: when(-60 * 24 * 9),
                state: "done",
              },
              {
                key: "day",
                title: t("dashboard.appointments.steps.day"),
                meta: when(60 * 24 * 2),
                state: "current",
              },
              { key: "in", title: t("dashboard.appointments.steps.checkedIn"), state: "upcoming" },
              { key: "stop", title: t("dashboard.appointments.steps.cancelled"), state: "stopped" },
            ]}
          />
        </Card>
      </Block>

      <Block id="dev-feedback" title={t("dashboard.dev.sections.feedback")}>
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <EmptyState
              icon={CalendarBlank}
              title={t("dashboard.appointments.empty.upcoming")}
              body={t("dashboard.appointments.emptyBody")}
              action={<Action variant="primary">{t("dashboard.findCare")}</Action>}
            />
          </Card>
          <div className="flex flex-col gap-4">
            <ErrorState message={t("dashboard.appointments.failed")} onRetry={() => undefined} />
            <ErrorState
              message={t("dashboard.appointments.failed")}
              onRetry={() => undefined}
              pending
            />
            <OfflineBanner className="rounded-xl" />
          </div>
        </div>
      </Block>

      <Block id="dev-overlays" title={t("dashboard.dev.sections.overlays")}>
        <Specimen label={t("dashboard.dev.sections.overlays")}>
          <Action onClick={() => setSheet("dialog")}>{t("dashboard.dev.sample.dialog")}</Action>
          <Action onClick={() => setSheet("side")}>{t("dashboard.dev.sample.side")}</Action>
          <Action
            variant="primary"
            onClick={() =>
              toast({
                title: t("dashboard.appointments.rescheduled"),
                action: { label: t("dashboard.appointments.view"), to: paths.appointments },
              })
            }
          >
            {t("dashboard.dev.sample.toast")}
          </Action>
          <Action
            onClick={() =>
              toast({ tone: "danger", title: t("dashboard.appointments.actionFailed") })
            }
          >
            {t("dashboard.dev.sample.toastError")}
          </Action>
          <CopyButton value={booking?.booking_code ?? ""} label={t("dashboard.dev.sample.copy")} />
        </Specimen>
        <AdaptiveSheet
          open={sheet !== null}
          onOpenChange={(open) => !open && setSheet(null)}
          desktop={sheet ?? "dialog"}
          title={t("dashboard.reschedule.title")}
          description={t("dashboard.dev.notes.sheet")}
          closeLabel={t("dashboard.close")}
          footer={
            <>
              <Action onClick={() => setSheet(null)}>{t("dashboard.cancel")}</Action>
              <Action variant="primary" icon={<MapPin className="size-5" />}>
                {t("dashboard.appointments.directions")}
              </Action>
            </>
          }
        >
          <KeyValue
            items={[
              { label: t("dashboard.appointments.facility"), value: booking?.facility_name ?? "—" },
              {
                label: t("dashboard.appointments.phone"),
                value: (
                  <span className="inline-flex items-center gap-1.5">
                    <Phone aria-hidden="true" className="size-4" />—
                  </span>
                ),
              },
            ]}
          />
        </AdaptiveSheet>
      </Block>
    </div>
  );
}
