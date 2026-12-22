import { isApiError, type Booking, type Hold, type PublicSlot } from "@medilink/api-client";
import { CaretLeft, CaretRight, Clock } from "@phosphor-icons/react";
import { Alert, Button, ConfirmDialog, Dialog, Skeleton } from "@medilink/ui";
import { formatDate, kigaliDate } from "@medilink/ui/i18n";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";

import { paths } from "../../app/paths";
import { useApi } from "../../app/services";
import { useToast } from "../../layout/Toasts";
import { bookingsKey } from "../booking/BookPage";
import { day, pick, time } from "../booking/discovery";
import { ErrorBlock } from "./kit";

// ---- cancel ----------------------------------------------------------------------------------

/** Cancel with its consequences spelled out; the badge changes only after the server agrees. */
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
  const cancel = useMutation({
    mutationFn: () => api.booking.cancel(booking.id, booking.version),
    onSuccess: (updated) => {
      queryClient.setQueryData([...bookingsKey, "detail", booking.id], updated);
      void queryClient.invalidateQueries({ queryKey: bookingsKey });
      toast({ title: t("dashboard.appointments.cancelled"), tone: "success" });
      onClose();
    },
  });
  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t("booking.upcoming.cancelTitle")}
      consequences={
        booking.can_change
          ? t("booking.upcoming.cancelBody", { code: booking.booking_code })
          : t("booking.upcoming.cancelLate", {
              time: `${day(booking.change_until, lang, "short")} ${time(booking.change_until, lang)}`,
            })
      }
      confirmLabel={t("booking.upcoming.cancelConfirm")}
      cancelLabel={t("booking.upcoming.keep")}
      closeLabel={t("dashboard.close")}
      tone="danger"
      busy={cancel.isPending}
      error={
        cancel.isError
          ? isApiError(cancel.error)
            ? cancel.error.message
            : t("dashboard.appointments.actionFailed")
          : undefined
      }
      onConfirm={() => cancel.mutate()}
    />
  );
}

// ---- reschedule ------------------------------------------------------------------------------

const addDays = (iso: string, days: number) => {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

function useSecondsLeft(until: string | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!until) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [until]);
  return until ? Math.max(0, Math.round((Date.parse(until) - now) / 1000)) : 0;
}

/**
 * Reschedule (upgrade 12 §5A): the facility's free times for the same service, week by week; a
 * chosen time is held for a few minutes (countdown) while the patient reviews; the new booking
 * exists only once the server confirms it.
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
  const secondsLeft = useSecondsLeft(hold?.expires_at ?? null);
  const expired = hold !== null && secondsLeft === 0;

  const slots = useQuery({
    queryKey: ["discovery", "slots", booking.facility_slug, booking.service_id, week],
    queryFn: () =>
      api.booking.slots(booking.facility_slug, { service_id: booking.service_id, date: week }),
  });
  const days = (slots.data?.days ?? []).filter((d) =>
    d.slots.some((s) => s.open_places > 0 && s.starts_at !== booking.starts_at),
  );
  const shownDay = days.find((d) => d.date === dayIso) ?? days[0];

  const take = useMutation({
    mutationFn: (chosen: PublicSlot) => api.booking.hold(chosen.id),
    onSuccess: (held, chosen) => {
      setSlot(chosen);
      setHold(held);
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
    release();
    onClose();
  };
  const back = () => {
    release();
    setHold(null);
    setSlot(null);
    confirm.reset();
  };
  const failure = (error: unknown) =>
    isApiError(error) ? error.message : t("dashboard.appointments.actionFailed");

  const reviewing = hold !== null && slot !== null;
  return (
    <Dialog
      open
      size="lg"
      onOpenChange={(open) => !open && close()}
      title={reviewing ? t("dashboard.reschedule.reviewTitle") : t("dashboard.reschedule.title")}
      description={
        reviewing
          ? undefined
          : `${pick(booking.service_name_i18n, lang)} · ${booking.facility_name}`
      }
      closeLabel={t("dashboard.close")}
      footer={
        reviewing ? (
          <>
            <Button variant="secondary" onClick={back}>
              {t("dashboard.reschedule.otherTime")}
            </Button>
            <Button loading={confirm.isPending} disabled={expired} onClick={() => confirm.mutate()}>
              {t("dashboard.reschedule.confirm")}
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={close}>
            {t("dashboard.cancel")}
          </Button>
        )
      }
    >
      {reviewing ? (
        <div className="flex flex-col gap-4">
          <dl className="m-0 grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1 rounded-xl border border-border p-4">
              <dt className="text-body-sm text-fg-muted">{t("dashboard.reschedule.from")}</dt>
              <dd className="m-0 font-semibold text-fg-secondary tabular-nums line-through">
                {day(booking.starts_at, lang)} · {time(booking.starts_at, lang)}
              </dd>
            </div>
            <div className="flex flex-col gap-1 rounded-xl border border-brand/40 bg-brand-subtle p-4">
              <dt className="text-body-sm text-on-brand-subtle">{t("dashboard.reschedule.to")}</dt>
              <dd className="m-0 font-semibold tabular-nums text-fg">
                {day(slot.starts_at, lang)} · {time(slot.starts_at, lang)}
                {slot.doctor && (
                  <span className="block text-body-sm font-normal text-fg-secondary">
                    {slot.doctor}
                  </span>
                )}
              </dd>
            </div>
          </dl>
          {expired ? (
            <Alert tone="warning" role="alert">
              {t("dashboard.reschedule.expired")}
            </Alert>
          ) : (
            <p
              className="m-0 flex items-center gap-2 rounded-xl bg-attention-bg px-4 py-3 text-body-sm text-fg"
              aria-live="off"
            >
              <Clock aria-hidden="true" weight="bold" className="size-5 shrink-0 text-attention" />
              <span>
                {t("dashboard.reschedule.held")}{" "}
                <strong className="tabular-nums text-attention">
                  {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}
                </strong>
              </span>
            </p>
          )}
          {confirm.isError && (
            <Alert tone="danger" role="alert">
              {failure(confirm.error)}
            </Alert>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={week <= today}
              onClick={() => {
                setWeek(addDays(week, -7) < today ? today : addDays(week, -7));
                setDayIso(null);
              }}
              iconStart={<CaretLeft aria-hidden="true" className="size-4" />}
            >
              {t("dashboard.reschedule.earlier")}
            </Button>
            <span className="text-body-sm font-semibold tabular-nums text-fg-secondary">
              {formatDate(week, lang, { day: "numeric", month: "short" })} –{" "}
              {formatDate(addDays(week, 6), lang, { day: "numeric", month: "short" })}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setWeek(addDays(week, 7));
                setDayIso(null);
              }}
              iconEnd={<CaretRight aria-hidden="true" className="size-4" />}
            >
              {t("dashboard.reschedule.later")}
            </Button>
          </div>
          {slots.isPending ? (
            <Skeleton height="8rem" className="rounded-xl" />
          ) : slots.isError ? (
            <ErrorBlock
              message={t("dashboard.reschedule.loadFailed")}
              onRetry={() => void slots.refetch()}
            />
          ) : !shownDay ? (
            <p className="m-0 rounded-xl border border-dashed border-border p-6 text-center text-fg-secondary">
              {t("dashboard.reschedule.none")}
            </p>
          ) : (
            <>
              <div
                role="group"
                aria-label={t("dashboard.reschedule.days")}
                className="flex gap-2 overflow-x-auto pb-1"
              >
                {days.map((d) => (
                  <button
                    key={d.date}
                    type="button"
                    aria-pressed={d.date === shownDay.date}
                    onClick={() => setDayIso(d.date)}
                    className="flex min-w-16 shrink-0 cursor-pointer flex-col items-center rounded-xl border border-border px-3 py-2 text-fg transition-colors duration-150 hover:border-brand/50 aria-pressed:border-brand aria-pressed:bg-brand-subtle"
                  >
                    <span className="text-caption font-semibold uppercase text-fg-secondary">
                      {formatDate(d.date, lang, { weekday: "short" })}
                    </span>
                    <span className="font-heading text-h3 font-bold tabular-nums">
                      {formatDate(d.date, lang, { day: "numeric" })}
                    </span>
                  </button>
                ))}
              </div>
              <div
                role="group"
                aria-label={t("dashboard.reschedule.times")}
                className="grid grid-cols-3 gap-2 sm:grid-cols-4"
              >
                {shownDay.slots
                  .filter((s) => s.open_places > 0 && s.starts_at !== booking.starts_at)
                  .map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      disabled={take.isPending}
                      onClick={() => take.mutate(s)}
                      title={s.doctor ?? undefined}
                      className="min-h-11 cursor-pointer rounded-[10px] border border-border bg-surface font-semibold tabular-nums text-fg transition-colors duration-150 hover:border-brand hover:bg-brand-subtle disabled:cursor-wait disabled:opacity-60"
                    >
                      {time(s.starts_at, lang)}
                    </button>
                  ))}
              </div>
            </>
          )}
          {take.isError && (
            <Alert tone="danger" role="alert">
              {failure(take.error)}
            </Alert>
          )}
        </div>
      )}
    </Dialog>
  );
}
