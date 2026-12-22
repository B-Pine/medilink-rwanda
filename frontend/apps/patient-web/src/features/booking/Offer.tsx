import { isApiError, type Booking, type RespondInput } from "@medilink/api-client";
import {
  AdaptiveSheet,
  Alert,
  Button,
  buttonClassName,
  Card,
  SwitchField,
  TextField,
} from "@medilink/ui";
import { ArrowRight, CalendarDots, Clock, Copy } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useApi } from "../../app/services";
import { bookingsKey } from "./BookPage";
import { TimeChips, WeekStrip, type WeekDay } from "../dashboard/ui";
import { day, time } from "./discovery";

function useRespond(booking: Booking, onDone?: () => void) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: RespondInput) => api.booking.respond(booking.id, body),
    onSuccess: () => {
      onDone?.();
      void queryClient.invalidateQueries({ queryKey: bookingsKey });
    },
  });
}

/**
 * "Choose another time": a day, a free time, then the hold answers the offer (B10). The chip
 * spins while the server holds the time and answers; a time someone else took is struck through.
 */
function OtherTime({ booking, onClose }: { booking: Booking; onClose: () => void }) {
  const { t } = useTranslation();
  const api = useApi();
  const [date, setDate] = useState<string | null>(null);
  const [taken, setTaken] = useState<ReadonlySet<string>>(() => new Set());
  const week = useQuery({
    queryKey: ["booking", "offer-slots", booking.facility_slug, booking.service_id],
    queryFn: () => api.booking.slots(booking.facility_slug, { service_id: booking.service_id }),
  });
  const respond = useRespond(booking, onClose);
  const pick = useMutation({
    mutationFn: async (slotId: string) => {
      const hold = await api.booking.hold(slotId);
      return respond.mutateAsync({ hold_id: hold.hold_id });
    },
    onError: (error, slotId) => {
      if (isApiError(error) && error.status === 409) setTaken((ids) => new Set(ids).add(slotId));
    },
  });
  const days: WeekDay[] = (week.data?.days ?? []).map((d) => ({
    date: d.date,
    free: d.slots.filter((s) => !taken.has(s.id)).length,
  }));
  const chosen =
    days.find((d) => d.date === date && d.free > 0)?.date ??
    days.find((d) => d.free > 0)?.date ??
    null;
  const slots = week.data?.days.find((d) => d.date === chosen)?.slots ?? [];
  const error = pick.error ?? respond.error;
  return (
    <AdaptiveSheet
      open
      desktop="side"
      onOpenChange={(o) => !o && !pick.isPending && onClose()}
      title={t("booking.offer.otherTitle")}
      closeLabel={t("booking.upcoming.keep")}
      footer={
        <Button variant="secondary" onClick={onClose} disabled={pick.isPending}>
          {t("booking.upcoming.keep")}
        </Button>
      }
    >
      <div className="flex flex-col gap-6">
        {week.isPending ? (
          <p className="m-0 text-fg-secondary">{t("booking.offer.loading")}</p>
        ) : !chosen ? (
          <p className="m-0 rounded-2xl bg-subtle px-4 py-4 text-body-sm text-fg-secondary">
            {t("booking.offer.noTimes")}
          </p>
        ) : (
          <>
            <WeekStrip
              label={t("booking.offer.day")}
              days={days}
              value={chosen}
              onChange={(next) => {
                setDate(next);
                pick.reset();
              }}
            />
            <TimeChips
              label={t("booking.offer.times")}
              slots={slots}
              selectedId={null}
              holdingId={pick.isPending ? (pick.variables ?? null) : null}
              takenIds={taken}
              onSelect={(slot) => pick.mutate(slot.id)}
            />
          </>
        )}
        {error && (
          <Alert
            tone={isApiError(error) && error.status === 409 ? "warning" : "danger"}
            role="alert"
          >
            {isApiError(error) && error.status === 409
              ? t("booking.flow.takenNone")
              : isApiError(error)
                ? error.message
                : t("booking.flow.failed")}
          </Alert>
        )}
      </div>
    </AdaptiveSheet>
  );
}

/**
 * A disruption offer on a booking (contract S5 §6.1, B10): the facility moved it; keep the new
 * time, choose another one, or cancel (never a late cancellation).
 */
export function OfferBanner({ booking }: { booking: Booking }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? "rw";
  const [other, setOther] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const keep = useRef<HTMLButtonElement>(null);
  const respond = useRespond(booking, () => setCancelling(false));
  const change = booking.pending_change;
  if (!change) return null;
  const when = (iso: string) => `${day(iso, lang, "short")} ${time(iso, lang)}`;
  // a doctor swap keeps the time: show what really changed, never "08:00 → 08:00"
  const timeMoved =
    !!change.previous_starts_at &&
    new Date(change.previous_starts_at).getTime() !== new Date(booking.starts_at).getTime();
  const doctorMoved =
    !!change.previous_doctor && !!booking.doctor && change.previous_doctor !== booking.doctor;
  return (
    // a soft amber card (upgrade 18 §6.5): what changed, by when to answer, three answers
    <section
      aria-labelledby="offer-title"
      className="flex flex-col gap-4 rounded-[1.75rem] bg-attention-bg p-5 text-fg sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="offer-title" className="dash-h2 m-0 text-attention">
          {t("booking.offer.title")}
        </h2>
        <span className="inline-flex items-center gap-1.5 text-body-sm font-medium text-attention tabular-nums">
          <Clock aria-hidden="true" className="size-4" />
          {t("dashboard.overview.answerBy", { time: when(change.reply_by) })}
        </span>
      </div>
      {/* the change at a glance; the sentence below says the same in words */}
      <p
        aria-hidden="true"
        className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 font-heading text-h3 tabular-nums"
      >
        {timeMoved ? (
          <>
            <s className="text-fg-muted decoration-1">{when(change.previous_starts_at!)}</s>
            <ArrowRight className="size-5 text-attention" />
            <span className="font-semibold text-fg">{when(booking.starts_at)}</span>
          </>
        ) : doctorMoved ? (
          <>
            <s className="text-fg-muted decoration-1">{change.previous_doctor}</s>
            <ArrowRight className="size-5 text-attention" />
            <span className="font-semibold text-fg">{booking.doctor}</span>
          </>
        ) : (
          <span className="font-semibold text-fg">{when(booking.starts_at)}</span>
        )}
      </p>
      <p className="m-0">
        {timeMoved
          ? t("booking.offer.moved", {
              from: when(change.previous_starts_at!),
              to: when(booking.starts_at),
            })
          : t("booking.offer.movedTo", { to: when(booking.starts_at) })}
        {doctorMoved ? ` ${t("booking.offer.doctor", { doctor: booking.doctor })}` : ""}
      </p>
      <p className="m-0 text-body-sm text-fg-secondary">
        {change.auto_accept
          ? t("booking.offer.autoAccept", { time: when(change.reply_by) })
          : t("booking.offer.answer")}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          loading={respond.isPending && !cancelling}
          onClick={() => respond.mutate({ response: "accept", version: booking.version })}
        >
          {t("booking.offer.keep")}
        </Button>
        <Button variant="secondary" onClick={() => setOther(true)}>
          {t("booking.offer.other")}
        </Button>
        <Button variant="ghost" className="text-danger!" onClick={() => setCancelling(true)}>
          {t("booking.offer.cancel")}
        </Button>
      </div>
      {respond.isError && !cancelling && (
        <p role="alert" className="m-0 text-danger">
          {isApiError(respond.error) ? respond.error.message : t("booking.flow.failed")}
        </p>
      )}
      {other && <OtherTime booking={booking} onClose={() => setOther(false)} />}
      {cancelling && (
        <AdaptiveSheet
          open
          onOpenChange={(o) => !o && !respond.isPending && setCancelling(false)}
          title={t("booking.upcoming.cancelTitle")}
          description={t("booking.offer.cancelBody", { code: booking.booking_code })}
          closeLabel={t("booking.upcoming.keep")}
          initialFocus={keep}
          footer={
            <>
              <button
                ref={keep}
                type="button"
                onClick={() => setCancelling(false)}
                disabled={respond.isPending}
                className={buttonClassName({ variant: "secondary" })}
              >
                {t("dashboard.appointments.keep")}
              </button>
              <Button
                variant="danger"
                loading={respond.isPending}
                onClick={() => respond.mutate({ response: "cancel", version: booking.version })}
              >
                {t("booking.upcoming.cancelConfirm")}
              </Button>
            </>
          }
        >
          {respond.isError && (
            <Alert tone="danger" role="alert">
              {isApiError(respond.error) ? respond.error.message : t("booking.flow.failed")}
            </Alert>
          )}
        </AdaptiveSheet>
      )}
    </section>
  );
}

const feedKey = ["booking", "calendar-feed"] as const;

/**
 * Calendar subscription (contract S5 §6.1, B11): a private link for a calendar app, with the
 * family's bookings. The link is shown once; turning it off revokes it.
 */
export function CalendarFeedCard({ plain = false }: { plain?: boolean } = {}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? "rw";
  const api = useApi();
  const queryClient = useQueryClient();
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const status = useQuery({ queryKey: feedKey, queryFn: () => api.booking.calendarFeed.get() });
  const turnOn = useMutation({
    mutationFn: () => api.booking.calendarFeed.create(),
    onSuccess: (out) => {
      setUrl(out.url);
      void queryClient.invalidateQueries({ queryKey: feedKey });
    },
  });
  const turnOff = useMutation({
    mutationFn: () => api.booking.calendarFeed.revoke(),
    onSuccess: () => {
      setUrl(null);
      void queryClient.invalidateQueries({ queryKey: feedKey });
    },
  });
  const active = status.data?.is_active ?? false;
  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <Wrapper plain={plain}>
      <h2
        id="calendar-feed"
        className={
          plain ? "m-0 text-body font-semibold text-fg" : "m-0 flex items-center gap-2 text-h3"
        }
      >
        {!plain && (
          <CalendarDots aria-hidden="true" weight="duotone" className="size-6 text-brand" />
        )}
        {t("booking.feed.title")}
      </h2>
      <p className={plain ? "m-0 text-body-sm text-fg-secondary" : "m-0 text-fg-secondary"}>
        {t("booking.feed.body")}
      </p>
      <SwitchField
        label={t("booking.feed.toggle")}
        checked={active}
        disabled={status.isPending || turnOn.isPending || turnOff.isPending}
        onCheckedChange={(on) => (on ? turnOn.mutate() : turnOff.mutate())}
        stateLabel={active ? t("booking.feed.on") : t("booking.feed.off")}
      />
      {url && (
        <div className="flex flex-col gap-2">
          <TextField
            label={t("booking.feed.link")}
            value={url}
            readOnly
            hint={t("booking.feed.once")}
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void copy()}>
              <Copy aria-hidden="true" />
              {t("booking.feed.copy")}
            </Button>
            <a
              className="self-center font-semibold text-link"
              href={url.replace(/^https?:/, "webcal:")}
            >
              {t("booking.feed.open")}
            </a>
          </div>
          <p role="status" className="m-0 text-body-sm text-success">
            {copied ? t("booking.feed.copied") : ""}
          </p>
        </div>
      )}
      {active && !url && status.data?.created_at && (
        <p className="m-0 text-body-sm text-fg-muted">
          {t("booking.feed.since", { day: day(status.data.created_at, lang) })}
        </p>
      )}
      {(turnOn.isError || turnOff.isError || status.isError) && (
        <Alert tone="danger" role="alert">
          {t("booking.feed.failed")}
        </Alert>
      )}
    </Wrapper>
  );
}

/** plain: one part of the dashboard's soft side panel (upgrade 18), no card of its own. */
function Wrapper({ plain, children }: { plain: boolean; children: ReactNode }) {
  return plain ? (
    <section
      aria-labelledby="calendar-feed"
      className="flex flex-col gap-3 px-5 py-4 sm:px-6 sm:py-5"
    >
      {children}
    </section>
  ) : (
    <Card as="section" aria-labelledby="calendar-feed" className="flex flex-col gap-3">
      {children}
    </Card>
  );
}
