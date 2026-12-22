import type { Booking } from "@medilink/api-client";
import {
  CalendarBlank,
  CalendarPlus,
  DotsThree,
  IdentificationBadge,
  MapPin,
  XCircle,
} from "@phosphor-icons/react";
import {
  buttonClassName,
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@medilink/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";

import { paths } from "../../app/paths";
import { useApi } from "../../app/services";
import { bookingsKey } from "../booking/BookPage";
import { day, pick, time } from "../booking/discovery";
import { CancelAppointmentDialog, RescheduleDialog } from "./AppointmentDialogs";
import { isCancelled } from "./kit";
import { DateBlock, ProfileChip, Row, StatusBadge } from "./ui";

/*
 * One appointment in a list, and its ⋯ menu (upgrade 18 §6.4). Nothing changes on screen before
 * the server answers: the menu opens the reschedule and cancel sheets, which wait for it.
 */

export function usePastBookings(enabled = true) {
  const api = useApi();
  return useQuery({
    queryKey: [...bookingsKey, "past"],
    queryFn: () => api.booking.bookings("past"),
    enabled,
  });
}

export const canReschedule = (b: Booking) =>
  b.status === "confirmed" && b.can_change && !b.pending_change;
/** Cancelling stays possible after `change_until`; it then counts as late (existing rule). */
export const canCancel = (b: Booking) => b.status === "confirmed";
/** Confirmed, no open offer, but the change window has closed: say why, don't hide it. */
export const changesClosed = (b: Booking) =>
  b.status === "confirmed" && !b.can_change && !b.pending_change;
export const isLive = (b: Booking) => !isCancelled(b) && b.status !== "superseded";

/** "Changes closed at 14:00. Call the facility to change this visit." */
export function useClosedReason() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? "rw";
  return (b: Booking) =>
    t("dashboard.appointments.closedReason", {
      time: `${day(b.change_until, lang, "short")} ${time(b.change_until, lang)}`,
    });
}

/** "More actions" for one appointment: details, calendar, facility, reschedule, cancel. */
export function AppointmentMenu({
  booking,
  trigger = "icon",
}: {
  booking: Booking;
  trigger?: "icon" | "button";
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? "rw";
  const api = useApi();
  const navigate = useNavigate();
  const closedReason = useClosedReason();
  const [dialog, setDialog] = useState<"cancel" | "reschedule" | null>(null);
  const live = isLive(booking);
  const closed = changesClosed(booking);
  return (
    <>
      <Menu>
        <MenuTrigger
          aria-label={t("dashboard.appointments.more", {
            service: pick(booking.service_name_i18n, lang),
          })}
          className={
            trigger === "icon"
              ? "dash-press inline-flex size-11 cursor-pointer items-center justify-center rounded-full text-fg-secondary transition-colors duration-150 hover:bg-subtle hover:text-fg data-[state=open]:bg-subtle"
              : buttonClassName({ variant: "secondary", className: "dash-press px-3" })
          }
        >
          <DotsThree aria-hidden="true" weight="bold" className="size-5" />
        </MenuTrigger>
        <MenuContent className="w-72">
          <MenuItem onSelect={() => void navigate(paths.appointment(booking.id))}>
            <IdentificationBadge aria-hidden="true" className="size-5 text-fg-muted" />
            {t("dashboard.appointments.view")}
          </MenuItem>
          {live && (
            <MenuItem onSelect={() => window.location.assign(api.booking.icsUrl(booking.id))}>
              <CalendarPlus aria-hidden="true" className="size-5 text-fg-muted" />
              {t("booking.flow.addToCalendar")}
            </MenuItem>
          )}
          <MenuItem onSelect={() => void navigate(paths.facility(booking.facility_slug))}>
            <MapPin aria-hidden="true" className="size-5 text-fg-muted" />
            {t("dashboard.appointments.facilityPage")}
          </MenuItem>
          {(canReschedule(booking) || closed || canCancel(booking)) && <MenuSeparator />}
          {canReschedule(booking) && (
            <MenuItem onSelect={() => setDialog("reschedule")}>
              <CalendarBlank aria-hidden="true" className="size-5 text-fg-muted" />
              {t("dashboard.appointments.reschedule")}
            </MenuItem>
          )}
          {closed && (
            <MenuItem disabled className="items-start py-2">
              <CalendarBlank aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-fg-muted" />
              <span className="flex flex-col">
                <span>{t("dashboard.appointments.reschedule")}</span>
                <span className="text-caption text-fg-muted">{closedReason(booking)}</span>
              </span>
            </MenuItem>
          )}
          {canCancel(booking) && (
            <MenuItem onSelect={() => setDialog("cancel")} className="text-danger">
              <XCircle aria-hidden="true" className="size-5" />
              {t("dashboard.appointments.cancel")}
            </MenuItem>
          )}
        </MenuContent>
      </Menu>
      {dialog === "cancel" && (
        <CancelAppointmentDialog booking={booking} onClose={() => setDialog(null)} />
      )}
      {dialog === "reschedule" && (
        <RescheduleDialog booking={booking} onClose={() => setDialog(null)} />
      )}
    </>
  );
}

/**
 * A row: the date block (it morphs into the detail page's header), the service, "09:30 · facility
 * · doctor", whose visit when the account has several profiles, the status, then the ⋯ menu.
 */
export function AppointmentRow({
  booking,
  showWho,
  menu = true,
  className,
}: {
  booking: Booking;
  showWho: boolean;
  menu?: boolean;
  className?: string;
}) {
  const { i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? "rw";
  return (
    <Row
      to={paths.appointment(booking.id)}
      morph
      className={className}
      leading={<DateBlock iso={booking.starts_at} size="S" />}
      title={pick(booking.service_name_i18n, lang)}
      meta={[time(booking.starts_at, lang), booking.facility_name, booking.doctor]
        .filter(Boolean)
        .join(" · ")}
      trailing={
        <>
          {showWho && <ProfileChip name={booking.patient_display_name} />}
          <StatusBadge booking={booking} />
        </>
      }
      after={menu ? <AppointmentMenu booking={booking} /> : undefined}
    />
  );
}

/** "Mon 28 Dec · 08:00" in Kigali time. */
export function useWhen() {
  const { i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? "rw";
  return (iso: string) => `${day(iso, lang, "short")} · ${time(iso, lang)}`;
}
