import { isApiError, type Booking, type Hold, type PublicSlot } from "@medilink/api-client";
import { ArrowDown, Warning } from "@phosphor-icons/react";
import { AdaptiveSheet, Alert, buttonClassName, cx, Skeleton } from "@medilink/ui";
import { kigaliDate } from "@medilink/ui/i18n";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";

import { paths } from "../../app/paths";
import { useApi } from "../../app/services";
import { useToast } from "../../layout/Toasts";
import { bookingsKey } from "../booking/BookPage";
import { day, pick, time } from "../booking/discovery";
import {
  Action,
  DateBlock,
  ErrorState,
  HoldBar,
  ProfileChip,
  TimeChips,
  WeekStrip,
  type WeekDay,
} from "./ui";

/*
 * Changing an appointment (upgrade 18 §6.6): sheets from the bottom on phones; on wide screens a
 * small dialog for cancel and a 520 px side sheet for a new time. Nothing changes on screen until
 * the server says yes: buttons show that they are waiting, then the toast and the badge follow.
 */

/** The appointment the sheet is about: the date, the service, the time and place, and whose. */
function BookingSummary({ booking }: { booking: Booking }) {
  const { i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? "rw";
  return (
    <div className="flex items-center gap-4">
      <DateBlock iso={booking.starts_at} size="S" decorative />
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="m-0 font-semibold text-fg">{pick(booking.service_name_i18n, lang)}</p>
        <p className="m-0 text-body-sm text-fg-secondary tabular-nums">
          {time(booking.starts_at, lang)} · {booking.facility_name}
        </p>
        <ProfileChip name={booking.patient_display_name} className="mt-1 self-start" />
      </div>
    </div>
  );
}

// ---- cancel ----------------------------------------------------------------------------------

/**
 * Cancel with its consequences spelled out. "Keep appointment" has the focus, so Enter never
 * cancels by accident; the badge changes only after the server agrees.
 */
export function CancelAppointmentDialog({
  booking,
  onClose,
}: {
  booking: Booking;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? "rw";
  const api = useApi();
  const toast = useToast();
  const queryClient = useQueryClient();
  const keep = useRef<HTMLButtonElement>(null);
  const cancel = useMutation({
    mutationFn: () => api.booking.cancel(booking.id, booking.version),
    onSuccess: (updated) => {
      queryClient.setQueryData([...bookingsKey, "detail", booking.id], updated);
      void queryClient.invalidateQueries({ queryKey: bookingsKey });
      toast({ title: t("dashboard.appointments.cancelled"), tone: "success" });
      onClose();
    },
  });
  const late = !booking.can_change;
  return (
    <AdaptiveSheet
      open
      onOpenChange={(open) => !open && !cancel.isPending && onClose()}
      title={t("booking.upcoming.cancelTitle")}
      closeLabel={t("dashboard.close")}
      initialFocus={keep}
      footer={
        <>
          <button
            ref={keep}
            type="button"
            onClick={onClose}
            disabled={cancel.isPending}
            className={buttonClassName({ variant: "secondary", className: "dash-press" })}
          >
            {t("dashboard.appointments.keep")}
          </button>
          <Action variant="danger" pending={cancel.isPending} onClick={() => cancel.mutate()}>
            {t("booking.upcoming.cancelConfirm")}
          </Action>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <BookingSummary booking={booking} />
        {late ? (
          <p className="m-0 flex gap-3 rounded-2xl bg-attention-bg px-4 py-3 text-body-sm text-fg">
            <Warning aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-attention" />
            {t("booking.upcoming.cancelLate", {
              time: `${day(booking.change_until, lang, "short")} ${time(booking.change_until, lang)}`,
            })}
          </p>
        ) : (
          <p className="m-0 text-body text-fg-secondary">
            {t("booking.upcoming.cancelBody", { code: booking.booking_code })}
          </p>
        )}
        {cancel.isError && (
          <Alert tone="danger" role="alert">
            {isApiError(cancel.error)
              ? cancel.error.message
              : t("dashboard.appointments.actionFailed")}
          </Alert>
        )}
      </div>
    </AdaptiveSheet>
  );
}

// ---- reschedule ------------------------------------------------------------------------------

const addDays = (iso: string, days: number) => {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const isTaken = (error: unknown) => isApiError(error) && error.status === 409;

/**
 * Reschedule (upgrade 12 §5A, upgrade 18 §6.6): a week of days, then the free times of the chosen
 * day. Tapping a time holds it (the chip spins until the server answers); the review shows the old
 * and new time and how long the hold lasts. The new booking exists only once the server confirms
 * it, and closing the sheet gives the held time back.
 */
export function RescheduleDialog({ booking, onClose }: { booking: Booking; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? "rw";
  const api = useApi();
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const today = kigaliDate();
  const [week, setWeek] = useState(today);
  const [dayIso, setDayIso] = useState<string | null>(null);
  const [slot, setSlot] = useState<PublicSlot | null>(null);
  const [hold, setHold] = useState<Hold | null>(null);
  const [expired, setExpired] = useState(false);
  // times someone else took while the patient was choosing: shown struck through, not choosable
  const [taken, setTaken] = useState<ReadonlySet<string>>(() => new Set());

  const slots = useQuery({
    queryKey: ["discovery", "slots", booking.facility_slug, booking.service_id, week],
    queryFn: () =>
      api.booking.slots(booking.facility_slug, { service_id: booking.service_id, date: week }),
  });
  const openSlots = (date: string | null) =>
    (slots.data?.days.find((d) => d.date === date)?.slots ?? []).filter(
      (s) => s.open_places > 0 && s.starts_at !== booking.starts_at,
    );
  const weekDays: WeekDay[] = (slots.data?.days ?? []).map((d) => ({
    date: d.date,
    free: openSlots(d.date).filter((s) => !taken.has(s.id)).length,
  }));
  const shownDay =
    weekDays.find((d) => d.date === dayIso && d.free > 0)?.date ??
    weekDays.find((d) => d.free > 0)?.date ??
    null;

  const take = useMutation({
    mutationFn: (chosen: PublicSlot) => api.booking.hold(chosen.id),
    onSuccess: (held, chosen) => {
      setExpired(false);
      setSlot(chosen);
      setHold(held);
    },
    onError: (error, chosen) => {
      if (isTaken(error)) setTaken((ids) => new Set(ids).add(chosen.id));
    },
  });
  const release = () => {
    if (hold && !expired) void api.booking.release(hold.hold_id).catch(() => undefined);
  };
  const confirm = useMutation({
    mutationFn: () => api.booking.reschedule(booking.id, booking.version, hold!.hold_id),
    onSuccess: (made) => {
      void queryClient.invalidateQueries({ queryKey: bookingsKey });
      toast({
        title: t("dashboard.appointments.rescheduled"),
        description: `${day(made.starts_at, lang)} · ${time(made.starts_at, lang)}`,
        action: { label: t("dashboard.appointments.view"), to: paths.appointment(made.id) },
      });
      onClose();
      void navigate(paths.appointment(made.id), { replace: true });
    },
  });
  const close = () => {
    if (confirm.isPending) return;
    release();
    onClose();
  };
  const back = () => {
    release();
    setHold(null);
    setSlot(null);
    setExpired(false);
    confirm.reset();
    take.reset();
  };
  const onExpire = useCallback(() => setExpired(true), []);
  const moveWeek = (days: number) => {
    const next = addDays(week, days);
    setWeek(next < today ? today : next);
    setDayIso(null);
    take.reset();
  };

  const reviewing = hold !== null && slot !== null;
  return (
    <AdaptiveSheet
      open
      desktop="side"
      onOpenChange={(open) => !open && close()}
      title={reviewing ? t("dashboard.reschedule.reviewTitle") : t("dashboard.reschedule.title")}
      description={`${pick(booking.service_name_i18n, lang)} · ${booking.facility_name}`}
      closeLabel={t("dashboard.close")}
      footer={
        reviewing ? (
          <>
            <Action variant="secondary" onClick={back} disabled={confirm.isPending}>
              {t("dashboard.reschedule.otherTime")}
            </Action>
            <Action
              variant="primary"
              pending={confirm.isPending}
              disabled={expired}
              onClick={() => confirm.mutate()}
            >
              {t("dashboard.reschedule.confirm")}
            </Action>
          </>
        ) : (
          <Action variant="secondary" onClick={close}>
            {t("dashboard.cancel")}
          </Action>
        )
      }
    >
      {reviewing ? (
        <div className="flex flex-col gap-5">
          {/* old time above, new time below: the change reads top to bottom */}
          <dl className="m-0 flex flex-col gap-1">
            <div className="flex flex-col gap-0.5">
              <dt className="text-body-sm text-fg-muted">{t("dashboard.reschedule.from")}</dt>
              <dd className="m-0 text-body text-fg-secondary tabular-nums line-through decoration-1">
                {day(booking.starts_at, lang)} · {time(booking.starts_at, lang)}
              </dd>
            </div>
            <ArrowDown aria-hidden="true" className="my-1 size-5 text-brand" />
            <div className="flex flex-col gap-0.5">
              <dt className="text-body-sm text-fg-muted">{t("dashboard.reschedule.to")}</dt>
              <dd className="m-0 flex flex-col gap-0.5">
                <span className="dash-h2 text-fg tabular-nums first-letter:uppercase">
                  {day(slot.starts_at, lang)} · {time(slot.starts_at, lang)}
                </span>
                {slot.doctor && (
                  <span className="text-body-sm text-fg-secondary">{slot.doctor}</span>
                )}
              </dd>
            </div>
          </dl>
          {expired ? (
            <Alert tone="warning" role="alert">
              {t("dashboard.reschedule.expired")}
            </Alert>
          ) : (
            <HoldBar
              expiresAt={hold.expires_at}
              text={(left) => t("booking.flow.holding", { time: left })}
              onExpire={onExpire}
            />
          )}
          <p className="m-0 text-body-sm text-fg-secondary">{t("dashboard.reschedule.oldFreed")}</p>
          {confirm.isError && (
            <Alert tone="danger" role="alert">
              {isApiError(confirm.error)
                ? confirm.error.message
                : t("dashboard.appointments.actionFailed")}
            </Alert>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <p className="m-0 text-body-sm text-fg-secondary tabular-nums">
            <span className="text-fg-muted">{t("dashboard.reschedule.from")}: </span>
            {day(booking.starts_at, lang)} · {time(booking.starts_at, lang)}
          </p>
          {slots.isPending ? (
            <div className="flex flex-col gap-4" aria-hidden="true">
              <Skeleton height="4.5rem" className="rounded-2xl" />
              <Skeleton height="6rem" className="rounded-2xl" />
            </div>
          ) : slots.isError ? (
            <ErrorState
              message={t("dashboard.reschedule.loadFailed")}
              onRetry={() => void slots.refetch()}
              pending={slots.isFetching}
            />
          ) : (
            <>
              <WeekStrip
                label={t("dashboard.reschedule.days")}
                days={weekDays}
                value={shownDay}
                onChange={(date) => {
                  setDayIso(date);
                  take.reset();
                }}
                onPrev={() => moveWeek(-7)}
                onNext={() => moveWeek(7)}
                prevDisabled={week <= today}
              />
              {shownDay ? (
                <TimeChips
                  label={t("dashboard.reschedule.times")}
                  slots={openSlots(shownDay)}
                  selectedId={null}
                  holdingId={take.isPending ? (take.variables?.id ?? null) : null}
                  takenIds={taken}
                  onSelect={(chosen) => take.mutate(chosen)}
                />
              ) : (
                <p
                  className={cx(
                    "m-0 flex flex-col items-start gap-1 rounded-2xl bg-subtle px-4 py-4",
                    "text-body-sm text-fg-secondary",
                  )}
                >
                  <span className="font-medium text-fg">{t("dashboard.reschedule.none")}</span>
                  {t("dashboard.reschedule.tryNext")}
                </p>
              )}
            </>
          )}
          {take.isError && (
            <Alert
              tone={isTaken(take.error) ? "warning" : "danger"}
              role="alert"
              title={isTaken(take.error) ? t("booking.flow.takenTitle") : undefined}
            >
              {isTaken(take.error)
                ? t("booking.flow.takenNone")
                : isApiError(take.error)
                  ? take.error.message
                  : t("dashboard.appointments.actionFailed")}
            </Alert>
          )}
        </div>
      )}
    </AdaptiveSheet>
  );
}
