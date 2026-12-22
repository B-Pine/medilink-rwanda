import {
  connectLive,
  isApiError,
  queueSockets,
  socketUrl,
  type PatientVisit,
} from "@medilink/api-client";
import {
  AdaptiveSheet,
  Alert,
  buttonClassName,
  ProgressDots,
  Skeleton,
  TextField,
} from "@medilink/ui";
import { formatTime } from "@medilink/ui/i18n";
import {
  Check,
  CloudSlash,
  MapPin,
  MegaphoneSimple,
  PersonSimpleWalk,
  Ticket,
  Warning,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";

import { paths } from "../../app/paths";
import { useApi } from "../../app/services";
import { env } from "../../env";
import { PageHeader } from "../dashboard/kit";
import {
  Action,
  EmptyState,
  LiveIndicator,
  Panel,
  TicketPass,
  Timeline,
  type TimelineState,
} from "../dashboard/ui";
import { arrivalKey } from "../dashboard/visits";
import { useProfiles } from "../profile/ProfileLayout";

export const trackerKey = ["tracker", "visits"] as const;

/** Today's active visits, live: socket notify-then-fetch, 20 s polling as a fallback. */
export function useActiveVisits() {
  const api = useApi();
  const queryClient = useQueryClient();
  useEffect(() => {
    if (env.useMocks) return;
    const live = connectLive(socketUrl(env.apiBaseUrl, queueSockets.patient), {
      onMessage: () => void queryClient.invalidateQueries({ queryKey: trackerKey }),
    });
    return () => live.close();
  }, [queryClient]);
  return useQuery({
    queryKey: trackerKey,
    queryFn: () => api.queue.patientVisits(),
    refetchInterval: 20_000,
  });
}

const STAGES = ["consultation", "payment", "pharmacy"] as const;
/**
 * `queue.pass_over_places` (contract sprint-05 §2.2): a remote ticket that reception has not
 * confirmed moves back when it comes this close to the front.
 */
export const PASS_OVER_PLACES = 5;

function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

/** Keep the screen on while the tracker is open (Wake Lock API, where supported). */
function useWakeLock() {
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> };
    };
    const request = () => {
      nav.wakeLock?.request("screen").then(
        (l) => (lock = l),
        () => undefined,
      );
    };
    request();
    const again = () => document.visibilityState === "visible" && request();
    document.addEventListener("visibilitychange", again);
    return () => {
      document.removeEventListener("visibilitychange", again);
      void lock?.release().catch(() => undefined);
    };
  }, []);
}

const time = (iso: string, lang: string) => formatTime(iso, lang);

/** /dashboard/queue/:visitId (design 07 §3.3, upgrade 18 §6.7): the signature screen. */
export function TrackerPage() {
  const { t, i18n } = useTranslation();
  const { visitId = "" } = useParams();
  const visits = useActiveVisits();
  const online = useOnline();
  useWakeLock();
  const visit = visits.data?.results.find((v) => v.visit_id === visitId);
  const lang = i18n.resolvedLanguage ?? "rw";

  return (
    <div className="flex w-full flex-col gap-6 lg:gap-8">
      <PageHeader
        title={t("tracker.title")}
        back={{ to: paths.queue, label: t("dashboard.queue.back") }}
        actions={visit && <LiveIndicator status={online ? "live" : "offline"} />}
      />
      {!online && visits.data && (
        <p
          role="status"
          className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl bg-attention-bg px-4 py-3 text-body-sm text-fg"
        >
          <CloudSlash aria-hidden="true" className="size-5 shrink-0 text-attention" />
          <span className="font-medium">{t("tracker.offline")}</span>
          <span className="text-fg-secondary tabular-nums">
            {t("tracker.lastUpdated", {
              time: time(visits.data.results[0]?.updated_at ?? new Date().toISOString(), lang),
            })}
          </span>
        </p>
      )}
      {visits.isPending && <Skeleton height="16rem" className="rounded-3xl" />}
      {visits.data && !visit && (
        <EmptyState
          icon={Ticket}
          title={t("tracker.noVisitTitle")}
          body={t("tracker.noVisit")}
          headingLevel={2}
          action={
            <Link to={paths.queue} className={buttonClassName({ variant: "secondary" })}>
              {t("dashboard.queue.back")}
            </Link>
          }
        />
      )}
      {visit && <Tracker visit={visit} lang={lang} />}
    </div>
  );
}

function Tracker({ visit, lang }: { visit: PatientVisit; lang: string }) {
  const { t } = useTranslation();
  const called = visit.state === "called";
  const waiting = visit.state === "waiting";
  const [acknowledged, setAcknowledged] = useState<string | null>(null);
  const takeover = called && acknowledged !== `${visit.visit_id}-${visit.version}`;
  const stageIndex = STAGES.indexOf(visit.stage as (typeof STAGES)[number]);
  const showWho = (useProfiles().data?.results.length ?? 0) > 1;
  const steps = STAGES.map((stage, i) => {
    const state: TimelineState =
      i < stageIndex ? "done" : i === stageIndex ? "current" : "upcoming";
    return { key: stage, title: t(`tracker.stages.${stage}`), state };
  });

  return (
    // the pass and what to do now; the visit's steps and the way out beside it
    <div className="grid items-start gap-8 lg:grid-cols-12 lg:gap-10">
      {takeover && (
        <CalledTakeover
          visit={visit}
          onAcknowledge={() => setAcknowledged(`${visit.visit_id}-${visit.version}`)}
        />
      )}
      <div className="flex min-w-0 flex-col gap-8 lg:col-span-8">
        <TicketPass
          visit={visit}
          layout="row"
          raised
          metrics={false}
          showWhose={showWho}
          headline={<Readout visit={visit} lang={lang} />}
          footer={
            <p className="m-0 flex flex-wrap gap-x-2 gap-y-1 text-caption text-fg-muted">
              <span className="tabular-nums">
                {t("dashboard.queue.updated", { time: time(visit.updated_at, lang) })}
              </span>
              <span aria-hidden="true">·</span>
              <span>{t(`dashboard.queue.arrival.${arrivalKey(visit)}`)}</span>
            </p>
          }
        />

        {visit.is_remote && !visit.remote_arrival_confirmed_at && waiting && (
          <RemoteArrival visit={visit} />
        )}
        {waiting && visit.travel_minutes === null && <TravelTime visit={visit} />}
      </div>

      <Panel className="lg:sticky lg:top-[5.5rem] lg:col-span-4">
        <section aria-labelledby="stages" className="flex flex-col gap-4 px-5 py-5 sm:px-6">
          <h2 id="stages" className="m-0 text-body font-semibold text-fg">
            {t("tracker.stagesTitle")}
          </h2>
          <Timeline steps={steps} />
        </section>
        {waiting && (
          <div className="px-3 py-3">
            <CancelVisit visit={visit} />
          </div>
        )}
      </Panel>
    </div>
  );
}

/**
 * What the patient came to see, large: the people ahead (a polite live region), the facility's
 * own estimate or why there is none, and when to leave home. Called: where to go, assertively.
 */
function Readout({ visit, lang }: { visit: PatientVisit; lang: string }) {
  const { t } = useTranslation();
  const est = visit.estimate;
  if (visit.state === "called")
    return (
      <p className="dash-h2 m-0 text-fg" aria-live="assertive">
        {t("tracker.calledTo", { room: visit.service_point ?? "" })}
      </p>
    );
  if (visit.state === "in_service")
    return <p className="dash-h2 m-0 text-brand">{t("tracker.inService")}</p>;
  if (visit.state !== "waiting")
    return <p className="dash-h2 m-0 text-fg">{t(`dashboard.queue.state.${visit.state}`)}</p>;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2.5" aria-live="polite">
        <ProgressDots ahead={visit.ahead} label={t("tracker.ahead", { count: visit.ahead })} />
        <p className="m-0 font-heading text-h2 font-semibold tracking-tight text-fg tabular-nums md:text-h1">
          {t("tracker.ahead", { count: visit.ahead })}
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        {est.status ? (
          <p className="m-0 text-body font-medium text-attention">
            {t(`tracker.status.${est.status}`, { time: est.until ? time(est.until, lang) : "" })}
          </p>
        ) : est.min !== null && est.max !== null ? (
          <p className="m-0 font-heading text-h3 font-semibold text-attention tabular-nums">
            {t("tracker.wait", { min: est.min, max: est.max })}
          </p>
        ) : (
          <p className="m-0 text-body text-fg-secondary">{t("dashboard.queue.noEstimateYet")}</p>
        )}
        {visit.leave_by && (
          <p className="m-0 inline-flex items-center gap-2 text-body font-medium text-fg tabular-nums">
            <PersonSimpleWalk aria-hidden="true" className="size-5 text-brand" />
            {t("tracker.leaveBy", { time: time(visit.leave_by, lang) })}
          </p>
        )}
      </div>
    </div>
  );
}

/** "Minutes from home to here": the facility's estimate then gives a time to leave home. */
function TravelTime({ visit }: { visit: PatientVisit }) {
  const { t } = useTranslation();
  const api = useApi();
  const queryClient = useQueryClient();
  const [minutes, setMinutes] = useState("");
  const save = useMutation({
    mutationFn: () => api.queue.setTravelTime(visit.facility_id, Number(minutes)),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: trackerKey }),
  });
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (minutes && !save.isPending) save.mutate();
      }}
      className="flex flex-wrap items-end gap-3"
    >
      <TextField
        label={t("tracker.travelLabel")}
        hint={t("tracker.travelHint")}
        type="number"
        inputMode="numeric"
        min={0}
        max={600}
        value={minutes}
        onChange={(e) => setMinutes(e.target.value)}
        className="w-full max-w-64"
      />
      <Action type="submit" disabled={!minutes} pending={save.isPending}>
        {t("tracker.travelSave")}
      </Action>
      {save.isError && (
        <p role="alert" className="m-0 w-full text-body-sm text-danger">
          {t("tracker.failed")}
        </p>
      )}
    </form>
  );
}

/**
 * Remote joiners (design 07 §3.3 "I'm here – check in"; decision 2026-10-31): "I'm here" only
 * tells reception the patient says they arrived. Reception confirms the arrival; until then the
 * pass-over rule applies, so the section warns near the front of the queue.
 */
function RemoteArrival({ visit }: { visit: PatientVisit }) {
  const { t } = useTranslation();
  const api = useApi();
  const queryClient = useQueryClient();
  const claimed = Boolean(visit.remote_arrival_claimed_at);
  const here = useMutation({
    mutationFn: () => api.booking.arrived(visit.visit_id),
    onSuccess: (updated) => {
      queryClient.setQueryData<{ results: PatientVisit[] }>(trackerKey, (old) =>
        old
          ? { results: old.results.map((v) => (v.visit_id === updated.visit_id ? updated : v)) }
          : old,
      );
      void queryClient.invalidateQueries({ queryKey: trackerKey });
    },
    onError: (error) => {
      if (isApiError(error) && error.status === 409)
        void queryClient.invalidateQueries({ queryKey: trackerKey });
    },
  });
  const nearFront = visit.ahead <= PASS_OVER_PLACES;

  return (
    <section aria-labelledby="remote-arrival" className="flex flex-col gap-4">
      <h2 id="remote-arrival" className="dash-h2 m-0 flex items-center gap-2 text-fg">
        <MapPin aria-hidden="true" className="size-6 text-brand" />
        {t("tracker.remote.title")}
      </h2>
      {nearFront && (
        <div className="flex gap-3 rounded-2xl bg-attention-bg px-4 py-3 text-body-sm text-fg">
          <Warning aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-attention" />
          <p className="m-0 flex flex-col gap-0.5">
            <strong className="font-semibold">{t("tracker.remote.passOverTitle")}</strong>
            <span>
              {claimed ? t("tracker.remote.passOverClaimed") : t("tracker.remote.passOver")}
            </span>
          </p>
        </div>
      )}
      {claimed ? (
        <p className="m-0 flex items-start gap-2 text-fg-secondary" role="status">
          <Check aria-hidden="true" weight="bold" className="mt-1 size-4 shrink-0 text-brand" />
          {t("tracker.remote.claimed")}
        </p>
      ) : (
        <>
          <p className="m-0 text-fg-secondary">{t("tracker.remote.body")}</p>
          <Action
            variant="primary"
            size="lg"
            pending={here.isPending}
            icon={<MapPin className="size-5" />}
            onClick={() => here.mutate()}
            className="w-full sm:w-auto sm:self-start"
          >
            {t("tracker.remote.here")}
          </Action>
        </>
      )}
      {here.isError && (
        <Alert tone="danger" role="alert">
          {isApiError(here.error) && here.error.status === 409
            ? t("tracker.remote.changed")
            : t("tracker.failed")}
        </Alert>
      )}
    </section>
  );
}

/** Leave the queue, after a confirmation; "Keep my place" has the focus. */
function CancelVisit({ visit }: { visit: PatientVisit }) {
  const { t } = useTranslation();
  const api = useApi();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const keep = useRef<HTMLButtonElement>(null);
  const [confirming, setConfirming] = useState(false);
  const cancel = useMutation({
    mutationFn: () => api.queue.cancelVisit(visit.visit_id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: trackerKey });
      void navigate(paths.queue);
    },
  });
  return (
    <>
      <Action variant="ghost" block className="text-danger!" onClick={() => setConfirming(true)}>
        {t("tracker.cancel")}
      </Action>
      {confirming && (
        <AdaptiveSheet
          open
          onOpenChange={(o) => !o && !cancel.isPending && setConfirming(false)}
          title={t("tracker.cancelTitle")}
          description={t("tracker.cancelBody", { ticket: visit.ticket_number })}
          closeLabel={t("tracker.close")}
          initialFocus={keep}
          footer={
            <>
              <button
                ref={keep}
                type="button"
                onClick={() => setConfirming(false)}
                disabled={cancel.isPending}
                className={buttonClassName({ variant: "secondary", className: "dash-press" })}
              >
                {t("tracker.keep")}
              </button>
              <Action variant="danger" pending={cancel.isPending} onClick={() => cancel.mutate()}>
                {t("tracker.cancelConfirm")}
              </Action>
            </>
          }
        >
          {cancel.isError ? (
            <Alert tone="danger" role="alert">
              {t("tracker.failed")}
            </Alert>
          ) : null}
        </AdaptiveSheet>
      )}
    </>
  );
}

/**
 * "You're called → Room 4" (design 07 §3.3, design 02 §4): the whole screen turns emerald, with a
 * sound and vibration that repeat every 30 s until the patient taps "I'm coming".
 */
function CalledTakeover({
  visit,
  onAcknowledge,
}: {
  visit: PatientVisit;
  onAcknowledge: () => void;
}) {
  const { t } = useTranslation();
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    button.current?.focus();
    // One AudioContext for the whole takeover (browsers limit how many a page may open)
    let context: AudioContext | null = null;
    const alert = () => {
      navigator.vibrate?.([400, 150, 400]);
      try {
        context ??= new AudioContext();
        const osc = context.createOscillator();
        const gain = context.createGain();
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.25, context.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.8);
        osc.connect(gain).connect(context.destination);
        osc.start();
        osc.stop(context.currentTime + 0.8);
      } catch {
        // audio not allowed yet: vibration and the screen still tell the patient
      }
    };
    alert();
    const timer = setInterval(alert, 30_000);
    return () => {
      clearInterval(timer);
      void context?.close().catch(() => undefined);
    };
  }, []);
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="called-title"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-primary px-6 text-center text-on-primary"
    >
      <MegaphoneSimple
        aria-hidden="true"
        weight="fill"
        className="size-16 animate-pulse motion-reduce:animate-none"
      />
      <h2 id="called-title" className="m-0 font-heading text-display">
        {t("tracker.called")}
      </h2>
      <p className="dash-ticket-number m-0">{visit.ticket_number}</p>
      <p className="m-0 font-heading text-h1">
        {t("tracker.goTo", { room: visit.service_point ?? "" })}
      </p>
      <button
        ref={button}
        type="button"
        onClick={onAcknowledge}
        className="dash-press min-h-14 cursor-pointer rounded-full bg-on-primary px-10 font-heading text-h3 font-semibold text-primary shadow-hero"
      >
        {t("tracker.coming")}
      </button>
    </div>
  );
}
