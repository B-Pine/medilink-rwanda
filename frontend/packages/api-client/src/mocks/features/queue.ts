import { http, HttpResponse, ws } from "msw";

import type {
  DisplayLink,
  DutyRow,
  DutyState,
  Estimate,
  PatientVisit,
  ReportTable,
  Stage,
  TicketRow,
  TicketState,
} from "../../features/queue";
import type { LanguageCode } from "../../types";
import { FACILITIES } from "../data";
import type { FeatureMockFactory } from "../features";
import { fieldError, id, now, rule, s1, str } from "./s1-common";
import { checkInMockBooking, remoteJoinMockService } from "./booking";
import { patientsStore } from "./patients";
import { facilityReportCsv, facilityReportMock, REPORT_TABLES, reportPeriod } from "./report";
import { MEMBERSHIP_BY_EMAIL, SETUP_IDS } from "./setup";

/**
 * S4 mocks (sprint-04 §6.3): today's queue at Kigali Clinic. General (G) and Pediatrics (P), six
 * waiting incl. one priority and one emergency, one called, one in service; Dr Keza on duty in
 * Room 1; display token `MOCK_DISPLAY_TOKEN`; patient Mukamana with an active ticket.
 *
 * S5 additions (sprint-05 §2.2): two remote joiners in General (one tapped "I'm here", one has
 * not), remote join and "I'm here" for patients, reception's confirm arrival, and booked check-in
 * with the grace window (later than slot + 15 min: `late`, queued as a walk-in).
 */
export const MOCK_DISPLAY_TOKEN = "mock-display-token";
const MOCK_PATIENT_ID = "9b2f1c3d-1111-4000-8000-000000000001";
/** #201: the visits at the lab (their tests are in the lab mock). */
export const MOCK_LAB_VISITS = {
  waiting: "7c000000-0000-4000-8000-0000000000a1",
  inProgress: "7c000000-0000-4000-8000-0000000000a2",
};

interface MockTicket extends TicketRow {
  patient_id: string;
  full_name: string;
  started_at: string | null;
  /** Kigali Clinic unless the patient joined another facility's queue from the phone. */
  facility_id: string;
  facility_name: string;
  service_name_i18n: Partial<Record<LanguageCode, string>>;
  /** Idempotency-Key of the remote join that created the ticket. */
  join_key: string | null;
}

const KIGALI_GENERAL_I18N = {
  en: "General consultation",
  rw: "Kwisuzumisha rusange",
  fr: "Consultation générale",
};
/** `queue.grace_after_minutes` (sprint-05 §2.2). */
const GRACE_AFTER_MS = 15 * 60_000;
const ACTIVE: TicketState[] = ["waiting", "called", "in_service", "on_hold"];

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

function seed() {
  let seq = { [SETUP_IDS.sGen]: 16, [SETUP_IDS.sPed]: 3 } as Record<string, number>;
  const make = (
    service: string,
    name: string,
    age: number,
    sex: "female" | "male",
    arrived: number,
    extra: Partial<MockTicket> = {},
  ): MockTicket => {
    seq[service] = (seq[service] ?? 0) + 1;
    const prefix = service === SETUP_IDS.sGen ? "G" : "P";
    return {
      id: id(),
      visit_id: id(),
      patient_id: id(),
      full_name: name,
      number: `${prefix}-${String(seq[service]).padStart(3, "0")}`,
      state: "waiting",
      stage: "consultation",
      service_id: service,
      display_name: `${name.split(" ")[0]} ${name.split(" ").at(-1)?.[0] ?? ""}.`,
      age_years: age,
      sex,
      flags: [],
      priority_rank: 3,
      arrival_at: minutesAgo(arrived),
      called_at: null,
      assigned_membership_id: null,
      service_point: null,
      step_out_until: null,
      position: null,
      slot_starts_at: null,
      late: false,
      is_remote: false,
      remote_arrival_claimed_at: null,
      remote_arrival_confirmed_at: null,
      reason_text: "",
      symptoms: [],
      allergies: [],
      version: 1,
      started_at: null,
      facility_id: FACILITIES.kigaliClinic.id,
      facility_name: FACILITIES.kigaliClinic.name,
      service_name_i18n: KIGALI_GENERAL_I18N,
      join_key: null,
      ...extra,
    };
  };
  const tickets: MockTicket[] = [
    make(SETUP_IDS.sGen, "Uwase Claudine", 34, "female", 70, {
      state: "in_service",
      called_at: minutesAgo(12),
      started_at: minutesAgo(11),
      assigned_membership_id: SETUP_IDS.mKeza,
      service_point: "Room 1",
    }),
    make(SETUP_IDS.sGen, "Habimana Eric", 41, "male", 62, {
      flags: ["unpaid"],
      reason_text: "Cough for a week, worse at night.",
      symptoms: ["Cough", "Fever"],
    }),
    make(SETUP_IDS.sGen, "Nshimiyimana Patrick", 72, "male", 55, {
      flags: ["priority:elderly"],
      priority_rank: 2,
    }),
    make(SETUP_IDS.sGen, "Mukamana Jeanne", 42, "female", 40, { patient_id: MOCK_PATIENT_ID }),
    make(SETUP_IDS.sGen, "Ingabire Divine", 25, "female", 31, {
      flags: ["insurance_unverified", "no_phone"],
      symptoms: ["Headache"],
    }),
    make(SETUP_IDS.sGen, "Kamanzi Olivier", 19, "male", 8, {
      flags: ["emergency", "red_flag"],
      reason_text: "Chest pain since this morning, hard to breathe.",
      symptoms: ["Chest pain", "Difficulty breathing"],
      priority_rank: 0,
    }),
    make(SETUP_IDS.sPed, "Keza Aline", 6, "female", 35, {
      state: "called",
      called_at: minutesAgo(1),
      service_point: "Room 2",
    }),
    make(SETUP_IDS.sPed, "Mugisha Ivan", 3, "male", 20),
    // S5 remote joiners: one tapped "I'm here" (reception has not confirmed), one not arrived
    make(SETUP_IDS.sGen, "Uwera Diane", 29, "female", 6, {
      is_remote: true,
      remote_arrival_claimed_at: minutesAgo(2),
    }),
    make(SETUP_IDS.sGen, "Mugabo Jean", 52, "male", 4, { is_remote: true }),
    // #200: two patients waiting for the triage nurse (Mukeshimana Odette, triage@medilink.test)
    make(SETUP_IDS.sGen, "Mukandayisenga Rose", 58, "female", 14, {
      stage: "triage",
      reason_text: "Headache and dizziness since yesterday.",
      symptoms: ["Headache", "Dizziness"],
      allergies: ["Penicillin"],
    }),
    make(SETUP_IDS.sGen, "Niyonzima Didier", 4, "male", 9, {
      stage: "triage",
      reason_text: "Fever and vomiting since last night.",
      symptoms: ["Fever", "Vomiting"],
    }),
    // #201: Dr Keza sent one patient to the lab (Habyarimana Theogene, lab@medilink.test); another
    // gave her samples and waits for the results
    make(SETUP_IDS.sGen, "Uwimana Grace", 31, "female", 48, {
      stage: "lab",
      visit_id: MOCK_LAB_VISITS.waiting,
      arrival_at: minutesAgo(6),
      flags: ["unpaid"],
    }),
    make(SETUP_IDS.sGen, "Nkurunziza Jean", 45, "male", 65, {
      stage: "lab",
      state: "on_hold",
      visit_id: MOCK_LAB_VISITS.inProgress,
      arrival_at: minutesAgo(25),
      called_at: minutesAgo(22),
      service_point: "Laboratory",
    }),
  ];
  const duty: DutyRow[] = [
    {
      membership_id: SETUP_IDS.mKeza,
      full_name: "Uwimana Keza",
      state: "on_duty",
      service_point_id: SETUP_IDS.pRoom1,
      service_point: "Room 1",
      until_at: null,
    },
  ];
  seq = { ...seq };
  return {
    tickets,
    duty,
    seq,
    events: [] as {
      id: string;
      ticket_id: string;
      action: string;
      from_state: string;
      to_state: string;
      actor_name: string | null;
      reason_code: string;
      reason_text: string;
      occurred_at: string;
      metadata: Record<string, string>;
    }[],
    reviews: new Set<string>(),
    links: [
      {
        id: id(),
        label: "Main waiting room",
        service_ids: [SETUP_IDS.sGen, SETUP_IDS.sPed],
        revoked_at: null,
        last_seen_at: minutesAgo(1),
        created_at: minutesAgo(60 * 24 * 3),
      },
    ] as (DisplayLink & { token?: string })[],
    travel: new Map<string, number>(),
  };
}

/** Who serves each stage (as `STAGE_PERMISSION` in the API). */
const STAGE_PERMISSION: Record<Stage, string> = {
  reception: "queue.operate",
  payment: "queue.operate",
  triage: "triage.operate",
  consultation: "queue.call",
  lab: "lab.operate",
  pharmacy: "pharmacy.dispense",
};
/** Stations that serve one stage only see that stage (as `SINGLE_STAGE` in the API). */
const SINGLE_STAGE: [string, Stage][] = [
  ["triage.operate", "triage"],
  ["lab.operate", "lab"],
];

const ORDER = (a: MockTicket, b: MockTicket) =>
  a.priority_rank - b.priority_rank || a.arrival_at.localeCompare(b.arrival_at);

/**
 * #201: the lab mock moves a visit's lab ticket. On hold once every sample is taken; back to the
 * ordering doctor (return priority, assigned) once every result is in.
 */
let liveLab: {
  ticket: (visitId: string) => TicketRow | null;
  sampled: (visitId: string) => void;
  back: (visitId: string, doctorMembershipId: string) => void;
} = { ticket: () => null, sampled: () => undefined, back: () => undefined };
export const mockLabQueue = {
  ticket: (visitId: string) => liveLab.ticket(visitId),
  sampled: (visitId: string) => liveLab.sampled(visitId),
  back: (visitId: string, doctorMembershipId: string) => liveLab.back(visitId, doctorMembershipId),
};
/** #201: Send to lab needs an ordered test (the lab mock answers). */
let hasLabOrders: (visitId: string) => boolean = () => true;
export function onMockLabOrders(check: (visitId: string) => boolean): void {
  hasLabOrders = check;
}

export const queueMocks: FeatureMockFactory = (context) => {
  const { api } = context;
  let db = seed();
  db.links[0]!.token = MOCK_DISPLAY_TOKEN;

  const staff = (request: Request, codes: string[]) => {
    const lang = context.languageFrom(request);
    const result = context.authenticatedStaff(lang);
    if ("error" in result) return { error: result.error };
    const granted = result.me.permissions as readonly string[];
    if (!result.me.active_facility_id || !codes.some((c) => granted.includes(c)))
      return {
        error: context.errorResponse(403, "permission_denied", s1("permissionDenied", lang)),
      };
    return { lang, me: result.me, granted };
  };
  const waiting = (service: string, stage: Stage = "consultation") =>
    db.tickets
      .filter(
        (t) =>
          t.service_id === service &&
          t.stage === stage &&
          t.state === "waiting" &&
          !(t.step_out_until && t.step_out_until > now()),
      )
      .sort(ORDER);
  const position = (t: MockTicket) =>
    t.state === "waiting"
      ? db.tickets.filter(
          (o) =>
            o.service_id === t.service_id &&
            o.stage === t.stage &&
            o.state === "waiting" &&
            ORDER(o, t) < 0,
        ).length
      : 0;
  const row = (t: MockTicket): TicketRow => {
    const {
      patient_id: _p,
      full_name: _n,
      started_at: _s,
      facility_id: _f,
      facility_name: _fn,
      service_name_i18n: _sn,
      join_key: _k,
      ...rest
    } = t;
    const flags = rest.flags.filter((f) => !["late", "remote", "remote_claimed"].includes(f));
    if (t.late) flags.push("late");
    if (t.is_remote && !t.remote_arrival_confirmed_at)
      flags.push(t.remote_arrival_claimed_at ? "remote_claimed" : "remote");
    return { ...rest, flags, position: position(t) };
  };
  const atKigali = (t: MockTicket) => t.facility_id === FACILITIES.kigaliClinic.id;
  /** The account's patients and link: the session profiles plus S3 links (guardian, delegate). */
  const accountPatients = (me: {
    email: string;
    profiles: { patient_id: string; display_name: string; relationship: string }[];
  }) => {
    const out = new Map<string, { name: string; relationship: string }>();
    for (const p of me.profiles)
      out.set(p.patient_id, { name: p.display_name, relationship: p.relationship });
    const store = patientsStore();
    for (const link of store.links)
      if (link.account_email === me.email && !link.revoked && !out.has(link.patient_id))
        out.set(link.patient_id, {
          name: store.patients.get(link.patient_id)?.full_name ?? "",
          relationship: link.relationship,
        });
    return out;
  };
  const patientSession = (request: Request) => {
    const lang = context.languageFrom(request);
    const result = context.authenticatedPatient(lang);
    return "error" in result ? { error: result.error } : { lang, me: result.me };
  };
  const estimate = (t: MockTicket | undefined): Estimate => {
    const onDuty = db.duty.filter((d) => d.state === "on_duty").length;
    if (!onDuty) {
      const brk = db.duty.find((d) => d.state === "break");
      if (brk) return { min: null, max: null, status: "break", until: brk.until_at };
      return { min: null, max: null, status: "none_on_duty", until: null };
    }
    const minutes = ((t ? position(t) : 0) * 15) / onDuty;
    return {
      min: Math.floor((minutes * 0.8) / 5) * 5,
      max: Math.max(Math.ceil((minutes * 1.25) / 5) * 5, 5),
      status: db.duty.some((d) => d.state === "emergency") ? "emergency" : null,
      until: null,
    };
  };
  /**
   * Mock-only review states (patient dashboard redesign, context.scenario): `called` puts the first
   * ticket on "your turn", `remote` adds a remote ticket for a dependant that still needs "I'm
   * here", `empty` shows no ticket. The seeds stay as they are.
   */
  const reviewStates = (rows: PatientVisit[]): PatientVisit[] => {
    const states = context.scenario();
    if (states.includes("empty")) return [];
    let out = rows;
    if (states.includes("called") && out[0])
      out = [
        { ...out[0], state: "called", service_point: "Room 4", ahead: 0, leave_by: null },
        ...out.slice(1),
      ];
    if (states.includes("remote"))
      out = [
        ...out,
        {
          visit_id: "9b2f1c3d-7777-4000-8000-0000000000e1",
          patient_id: "9b2f1c3d-1111-4000-8000-0000000000c1",
          patient_display_name: "Keza Uwase",
          facility_id: FACILITIES.remera.id,
          facility_name: FACILITIES.remera.name,
          service_name_i18n: {
            en: "General consultation",
            rw: "Kwisuzumisha muri rusange",
            fr: "Consultation générale",
          },
          ticket_number: "G-031",
          state: "waiting",
          stage: "consultation",
          service_point: null,
          ahead: 7,
          estimate: { min: 35, max: 55, status: null, until: null },
          leave_by: new Date(Date.now() + 18 * 60_000).toISOString(),
          travel_minutes: 15,
          is_remote: true,
          remote_arrival_claimed_at: null,
          remote_arrival_confirmed_at: null,
          version: 1,
          updated_at: now(),
        },
      ];
    return out;
  };
  /** PT1 row of the patient tracker. */
  const tracker = (t: MockTicket): PatientVisit => {
    const est = estimate(t);
    const travel = db.travel.get(t.facility_id) ?? null;
    return {
      visit_id: t.visit_id,
      patient_id: t.patient_id,
      patient_display_name: t.full_name,
      facility_id: t.facility_id,
      facility_name: t.facility_name,
      service_name_i18n: t.service_name_i18n,
      ticket_number: t.number,
      state: t.state,
      stage: t.stage,
      service_point: t.service_point,
      ahead: position(t),
      estimate: est,
      leave_by:
        travel !== null && est.min !== null && t.state === "waiting"
          ? new Date(Date.now() + (est.min - travel - 10) * 60_000).toISOString()
          : null,
      travel_minutes: travel,
      is_remote: t.is_remote,
      remote_arrival_claimed_at: t.remote_arrival_claimed_at,
      remote_arrival_confirmed_at: t.remote_arrival_confirmed_at,
      version: t.version,
      updated_at: now(),
    };
  };
  const event = (
    t: MockTicket,
    action: string,
    from: string,
    actor: string | null,
    reason = "",
    metadata: Record<string, string> = {},
  ) =>
    db.events.push({
      id: id(),
      ticket_id: t.id,
      action,
      from_state: from,
      to_state: t.state,
      actor_name: actor,
      reason_code: reason,
      reason_text: "",
      occurred_at: now(),
      metadata,
    });
  const notFound = (lang: LanguageCode) =>
    context.errorResponse(404, "not_found", context.message("notFound", lang));
  const stale = (lang: LanguageCode) =>
    context.errorResponse(409, "conflict", s1("conflict", lang));
  const labTicket = (visitId: string) =>
    db.tickets.find((t) => t.visit_id === visitId && t.stage === "lab" && ACTIVE.includes(t.state));
  liveLab = {
    ticket: (visitId) => {
      const t = labTicket(visitId);
      return t ? row(t) : null;
    },
    sampled: (visitId) => {
      const t = labTicket(visitId);
      if (!t || !["called", "in_service"].includes(t.state)) return;
      const before = t.state;
      t.state = "on_hold";
      t.version += 1;
      event(t, "sample_taken", before, null);
    },
    back: (visitId, doctorMembershipId) => {
      const t = labTicket(visitId);
      if (!t) return;
      const before = t.state;
      t.state = "moved_to_next_stage";
      t.version += 1;
      event(t, "lab_done", before, null);
      db.tickets.push({
        ...t,
        id: id(),
        state: "waiting",
        stage: "consultation",
        flags: [...t.flags.filter((f) => f !== "return"), "return"],
        priority_rank: Math.min(t.priority_rank, 1),
        version: 1,
        assigned_membership_id: doctorMembershipId,
        called_at: null,
        service_point: null,
      });
    },
  };

  return {
    reset() {
      db = seed();
      db.links[0]!.token = MOCK_DISPLAY_TOKEN;
    },
    handlers: [
      // Live sockets (contract §3.3): accepted and kept quiet; the mocks change data on request
      // only, so screens poll instead of waiting for notifications.
      ws.link("*/ws/v1/*").addEventListener("connection", () => undefined),
      http.get(`${api}/staff/reports/facility/`, async ({ request }) => {
        await context.settle();
        const ok = staff(request, ["reports.view"]);
        if ("error" in ok) return ok.error;
        const period = reportPeriod(new URL(request.url));
        if ("errors" in period) return fieldError(context, ok.lang, period.errors);
        return HttpResponse.json(facilityReportMock(period.from, period.to, period.group));
      }),
      http.get(`${api}/staff/reports/facility/export/`, ({ request }) => {
        const ok = staff(request, ["reports.view"]);
        if ("error" in ok) return ok.error;
        const url = new URL(request.url);
        const period = reportPeriod(url);
        const table = url.searchParams.get("table") as ReportTable | null;
        if ("errors" in period) return fieldError(context, ok.lang, period.errors);
        if (!table || !REPORT_TABLES.includes(table))
          return fieldError(context, ok.lang, { table: "Choose a report table." });
        const report = facilityReportMock(period.from, period.to, period.group);
        return new HttpResponse(facilityReportCsv(report, table), {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="report-${table}-${period.from}-${period.to}.csv"`,
          },
        });
      }),
      http.get(`${api}/staff/reports/operations/`, async ({ request }) => {
        await context.settle();
        const ok = staff(request, ["reports.view", "facility.configure"]);
        if ("error" in ok) return ok.error;
        // Deterministic synthetic history (no randomness, so tests are stable)
        const day = (back: number) => {
          const date = new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);
          const weekday = new Date(date).getUTCDay();
          const patients = weekday === 0 ? 0 : weekday === 6 ? 9 : 18 + ((back * 7) % 9);
          return {
            date,
            patients,
            completed: Math.max(0, patients - 2),
            median_wait_min: patients ? 34 + ((back * 5) % 21) : null,
            p90_wait_min: patients ? 70 + ((back * 3) % 25) : null,
            avg_consult_min: patients ? 13 + (back % 4) : null,
            left_rate_pct: patients ? back % 5 : null,
            walk_ins: patients,
            emergencies: back % 3 === 0 ? 1 : 0,
          };
        };
        const trend = Array.from({ length: 14 }, (_, i) => day(13 - i));
        const waitingNow = db.tickets.filter((t) => t.state === "waiting");
        const today = {
          ...trend[13]!,
          patients: db.tickets.length,
          completed: db.tickets.filter((t) => t.state === "completed").length,
        };
        const heat = [];
        for (let w = 0; w < 6; w++)
          for (const h of [7, 8, 9, 10, 11, 12, 13, 14, 15, 16])
            heat.push({
              weekday: w,
              hour: h,
              count: Math.max(0, (w < 5 ? 9 : 4) - Math.abs(h - 8) * (w < 5 ? 1.4 : 1)) | 0,
            });
        const services = [SETUP_IDS.sGen, SETUP_IDS.sPed].map((service_id) => {
          const wait = waitingNow.filter((t) => t.service_id === service_id);
          const doctors =
            service_id === SETUP_IDS.sGen ? db.duty.filter((d) => d.state === "on_duty").length : 0;
          return {
            service_id,
            name_i18n:
              service_id === SETUP_IDS.sGen
                ? {
                    en: "General consultation",
                    rw: "Kwisuzumisha rusange",
                    fr: "Consultation générale",
                  }
                : { en: "Child consultation", rw: "Kuvura abana", fr: "Consultation enfant" },
            waiting: wait.length,
            in_service: db.tickets.filter(
              (t) =>
                t.service_id === service_id && (t.state === "called" || t.state === "in_service"),
            ).length,
            longest_wait_min: Math.max(
              0,
              ...wait.map((t) =>
                Math.round((Date.now() - new Date(t.arrival_at).getTime()) / 60_000),
              ),
            ),
            doctors_on_duty: doctors,
            load:
              wait.length === 0
                ? "low"
                : doctors === 0
                  ? "high"
                  : wait.length / doctors < 4
                    ? "low"
                    : wait.length / doctors < 8
                      ? "medium"
                      : "high",
          };
        });
        return HttpResponse.json({
          today,
          same_day_last_week: day(7),
          trend: [...trend.slice(0, 13), today],
          now: {
            waiting: waitingNow.length,
            in_service: db.tickets.filter((t) => t.state === "called" || t.state === "in_service")
              .length,
            doctors_on_duty: db.duty.filter((d) => d.state === "on_duty").length,
            doctors_on_break: db.duty.filter((d) => d.state === "break").length,
          },
          services,
          arrivals_heatmap: heat,
          attention: {
            unreviewed_reorders: db.events.filter(
              (e) => e.action === "reorder" && !db.reviews.has(e.id),
            ).length,
            approvals_pending: 2,
            shifts_to_review: 2,
            unsigned_records: 3,
            disputes_open: 1,
            invitations_pending: 2,
            staff_without_mfa: 1,
            licence_days_left: 24,
          },
          finance: {
            collected_today_rwf: 184_500,
            payments_today: 27,
            bills_today: 31,
            open_balance_rwf: 42_800,
          },
          bookings: {
            expected_today: 14,
            checked_in_today: 9,
            no_shows_today: 2,
            no_show_rate_pct: 14,
          },
          on_duty: db.duty
            .filter((d) => d.state !== "off")
            .map((d) => ({ name: d.full_name, state: d.state, room: d.service_point ?? "" })),
          updated_at: now(),
        });
      }),
      http.get(`${api}/staff/queue/board/`, async ({ request }) => {
        await context.settle();
        const ok = staff(request, [
          "queue.operate",
          "queue.call",
          "pharmacy.dispense",
          "triage.operate",
          "lab.operate",
        ]);
        if ("error" in ok) return ok.error;
        // A triage nurse or lab technician sees their own stage only (upgrade 06 §2-3)
        const single = ["queue.operate", "queue.call", "pharmacy.dispense"].some((c) =>
          ok.granted.includes(c),
        )
          ? null
          : (SINGLE_STAGE.find(([code]) => ok.granted.includes(code))?.[1] ?? null);
        const keys = [
          ...new Set(
            db.tickets
              .filter(
                (t) => atKigali(t) && ACTIVE.includes(t.state) && (!single || t.stage === single),
              )
              .map((t) => `${t.service_id}|${t.stage}`),
          ),
        ];
        const queues = keys.map((key) => {
          const [service_id, stage] = key.split("|") as [string, Stage];
          const rows = db.tickets.filter((t) => t.service_id === service_id && t.stage === stage);
          const wait = waiting(service_id, stage);
          return {
            service_id,
            stage,
            waiting: wait.map(row),
            called: rows.filter((t) => t.state === "called").map(row),
            in_service: rows
              .filter((t) => t.state === "in_service" || t.state === "on_hold")
              .map(row),
            average_minutes: 15,
            estimate_next: estimate(wait.at(-1)),
          };
        });
        return HttpResponse.json({ queues, duty: db.duty, updated_at: now() });
      }),
      http.get(`${api}/staff/queue/mine/`, async ({ request }) => {
        await context.settle();
        const wanted = new URL(request.url).searchParams.get("stage");
        const stage = wanted === "triage" || wanted === "lab" ? wanted : null;
        const ok = staff(request, [stage ? STAGE_PERMISSION[stage] : "queue.call"]);
        if ("error" in ok) return ok.error;
        const me = MEMBERSHIP_BY_EMAIL[ok.me.email] ?? "unknown";
        const current = db.tickets.find(
          (t) =>
            t.assigned_membership_id === me && (t.state === "called" || t.state === "in_service"),
        );
        // #200, #201: the triage nurse and the lab serve every service
        const list = (
          stage
            ? [...waiting(SETUP_IDS.sGen, stage), ...waiting(SETUP_IDS.sPed, stage)].sort(ORDER)
            : waiting(SETUP_IDS.sGen)
        ).filter((t) => !t.assigned_membership_id || t.assigned_membership_id === me);
        if (stage)
          return HttpResponse.json({
            current: current ? row(current) : null,
            waiting: list.map(row),
            duty: null,
            service_ids: [SETUP_IDS.sGen, SETUP_IDS.sPed],
          });
        return HttpResponse.json({
          current: current ? row(current) : null,
          waiting: list.map(row),
          duty: db.duty.find((d) => d.membership_id === me) ?? null,
          service_ids: [SETUP_IDS.sGen],
        });
      }),
      http.post(`${api}/staff/queue/call-next/`, async ({ request }) => {
        await context.settle();
        const ok = staff(request, [
          "queue.call",
          "queue.operate",
          "pharmacy.dispense",
          "triage.operate",
          "lab.operate",
        ]);
        if ("error" in ok) return ok.error;
        const body = (await context.readJson(request)) ?? {};
        const stage = (str(body.stage) || "consultation") as Stage;
        if (!ok.granted.includes(STAGE_PERMISSION[stage]))
          return context.errorResponse(403, "permission_denied", s1("permissionDenied", ok.lang));
        const me = MEMBERSHIP_BY_EMAIL[ok.me.email] ?? "unknown";
        const duty = db.duty.find((d) => d.membership_id === me);
        // Only the doctor's room needs an on-duty status (as the API)
        if (stage === "consultation" && (!duty || duty.state !== "on_duty"))
          return context.errorResponse(
            422,
            "business_rule_violation",
            "Set yourself on duty before calling patients.",
          );
        if (
          db.tickets.some(
            (t) =>
              t.assigned_membership_id === me && (t.state === "called" || t.state === "in_service"),
          )
        )
          return context.errorResponse(
            409,
            "conflict",
            "Finish or release your current patient first.",
          );
        const next = waiting(str(body.service_id), stage).find(
          (t) => !t.assigned_membership_id || t.assigned_membership_id === me,
        );
        if (!next) return new HttpResponse(null, { status: 204 });
        next.state = "called";
        next.called_at = now();
        next.assigned_membership_id = me;
        next.service_point =
          stage === "triage"
            ? "Triage"
            : stage === "lab"
              ? "Laboratory"
              : (duty?.service_point ?? null);
        next.version += 1;
        event(next, "call", "waiting", ok.me.full_name);
        return HttpResponse.json(row(next));
      }),
      http.post(`${api}/staff/tickets/:ticketId/:action/`, async ({ request, params }) => {
        await context.settle();
        const action = str(params.action);
        const operate = [
          "transfer",
          "cancel",
          "left",
          "step-out",
          "priority",
          "emergency",
          "reorder",
          "confirm-arrival",
        ].includes(action);
        const target = db.tickets.find((x) => x.id === params.ticketId);
        const ok = staff(
          request,
          operate ? ["queue.operate"] : [STAGE_PERMISSION[target?.stage ?? "consultation"]],
        );
        if ("error" in ok) return ok.error;
        const t = target;
        if (!t) return notFound(ok.lang);
        const body = (await context.readJson(request)) ?? {};
        if (Number(body.version) !== t.version) return stale(ok.lang);
        const before = t.state;
        const reason = str(body.reason_code);
        const need = (...states: TicketState[]) => states.includes(t.state);
        const set = (state: TicketState) => {
          t.state = state;
        };
        switch (action) {
          case "start":
            if (!need("called")) return rule(context, ok.lang);
            set("in_service");
            t.started_at = now();
            break;
          case "recall":
            if (!need("called")) return rule(context, ok.lang);
            t.called_at = now();
            break;
          case "no-response":
            if (!need("called")) return rule(context, ok.lang);
            set("waiting");
            t.assigned_membership_id = null;
            t.flags = [...new Set([...t.flags, "no_response"])];
            t.arrival_at = new Date(Date.now()).toISOString();
            break;
          case "hold":
            if (!need("in_service")) return rule(context, ok.lang);
            set("on_hold");
            break;
          case "return":
            if (!need("on_hold")) return rule(context, ok.lang);
            set("waiting");
            t.priority_rank = Math.min(t.priority_rank, 1);
            t.flags = [...new Set([...t.flags, "return"])];
            break;
          case "complete":
            if (!need("in_service")) return rule(context, ok.lang);
            set("completed");
            break;
          case "next-stage": {
            if (!need("in_service", "waiting")) return rule(context, ok.lang);
            set("moved_to_next_stage");
            const next = {
              ...t,
              id: id(),
              state: "waiting" as TicketState,
              stage: str(body.stage) as Stage,
              version: 1,
              assigned_membership_id: null,
              called_at: null,
              service_point: null,
            };
            db.tickets.push(next);
            t.version += 1;
            event(t, "next_stage", before, ok.me.full_name);
            return HttpResponse.json(row(next));
          }
          case "send-to-lab": {
            // #201: the doctor ordered tests; the patient goes to the lab and comes back
            if (!need("in_service") || t.stage !== "consultation") return rule(context, ok.lang);
            if (!hasLabOrders(t.visit_id))
              return context.errorResponse(
                422,
                "business_rule_violation",
                "Order at least one test before sending the patient to the lab.",
              );
            set("moved_to_next_stage");
            const next: MockTicket = {
              ...t,
              id: id(),
              state: "waiting",
              stage: "lab",
              flags: t.flags.filter((f) => f !== "return"),
              priority_rank: t.priority_rank === 1 ? 3 : t.priority_rank,
              arrival_at: now(),
              version: 1,
              assigned_membership_id: null,
              called_at: null,
              service_point: null,
            };
            db.tickets.push(next);
            t.version += 1;
            event(t, "send_to_lab", before, ok.me.full_name);
            return HttpResponse.json(row(next));
          }
          case "triage": {
            // #200: the nurse sets the urgency and sends the patient to the doctor
            if (!need("in_service") || t.stage !== "triage") return rule(context, ok.lang);
            const urgency = str(body.urgency);
            const why = { reason_code: ["Give a reason."] };
            if (!["normal", "priority", "emergency"].includes(urgency))
              return fieldError(context, ok.lang, { urgency: "Choose how urgent it is." });
            if (urgency === "emergency" && !reason && !str(body.reason_text ?? "").trim())
              return context.errorResponse(422, "business_rule_violation", "Give a reason.", {
                fields: why,
              });
            if (urgency === "priority" && (!body.priority_class || !reason))
              return context.errorResponse(422, "business_rule_violation", "Give a reason.", {
                fields: why,
              });
            set("moved_to_next_stage");
            const flags = t.flags.filter((f) => f !== "emergency" && !f.startsWith("priority:"));
            if (urgency === "emergency") flags.unshift("emergency");
            if (urgency === "priority") flags.push(`priority:${str(body.priority_class)}`);
            const next: MockTicket = {
              ...t,
              id: id(),
              state: "waiting",
              stage: "consultation",
              flags,
              allergies: [],
              priority_rank:
                urgency === "emergency" ? 0 : urgency === "priority" ? 2 : t.priority_rank,
              version: 1,
              assigned_membership_id: null,
              called_at: null,
              service_point: null,
            };
            db.tickets.push(next);
            t.version += 1;
            event(t, "triage", before, ok.me.full_name, reason, { urgency });
            return HttpResponse.json(row(next));
          }
          case "transfer": {
            if (!need("waiting")) return rule(context, ok.lang);
            const service = str(body.service_id);
            if (!service || service === t.service_id)
              return fieldError(context, ok.lang, { service_id: "Choose another service." });
            set("transferred");
            db.seq[service] = (db.seq[service] ?? 0) + 1;
            const prefix = service === SETUP_IDS.sGen ? "G" : "P";
            const next = {
              ...t,
              id: id(),
              state: "waiting" as TicketState,
              service_id: service,
              number: `${prefix}-${String(db.seq[service]).padStart(3, "0")}`,
              version: 1,
            };
            db.tickets.push(next);
            t.version += 1;
            event(t, "transfer", before, ok.me.full_name);
            return HttpResponse.json(row(next));
          }
          case "cancel":
          case "left":
            if (!reason)
              return context.errorResponse(422, "business_rule_violation", "Give a reason.", {
                fields: { reason_code: ["Give a reason."] },
              });
            set(action === "cancel" ? "cancelled" : "left_without_service");
            break;
          case "confirm-arrival":
            // "I'm here" alone is only a claim: reception confirms the patient is on site
            if (!need("waiting") || !t.is_remote || t.remote_arrival_confirmed_at)
              return rule(context, ok.lang);
            t.remote_arrival_confirmed_at = now();
            break;
          case "step-out":
            t.step_out_until = new Date(
              Date.now() + Number(body.minutes ?? 10) * 60_000,
            ).toISOString();
            t.flags = [...new Set([...t.flags, "stepped_out"])];
            break;
          case "priority": {
            const klass = body.priority_class ? str(body.priority_class) : null;
            if (klass && !reason)
              return context.errorResponse(422, "business_rule_violation", "Give a reason.", {
                fields: { reason_code: ["Give a reason."] },
              });
            t.flags = t.flags.filter((f) => !f.startsWith("priority:"));
            if (klass) {
              t.flags.push(`priority:${klass}`);
              t.priority_rank = Math.min(t.priority_rank, 2);
            } else if (t.priority_rank === 2) t.priority_rank = 3;
            break;
          }
          case "emergency": {
            if (!reason && !str(body.reason_text ?? "").trim())
              return context.errorResponse(422, "business_rule_violation", "Give a reason.", {
                fields: { reason_code: ["Give a reason."] },
              });
            t.flags = [...new Set(["emergency", ...t.flags])];
            t.priority_rank = 0;
            break;
          }
          case "reorder": {
            const target = db.tickets.find((x) => x.id === body.before_ticket_id);
            if (!reason)
              return context.errorResponse(422, "business_rule_violation", "Give a reason.", {
                fields: { reason_code: ["Give a reason."] },
              });
            if (!target || target.state !== "waiting" || target.service_id !== t.service_id)
              return fieldError(context, ok.lang, {
                before_ticket_id: "Both tickets must wait in the same queue.",
              });
            const old = position(t);
            t.priority_rank = target.priority_rank;
            t.arrival_at = new Date(new Date(target.arrival_at).getTime() - 1).toISOString();
            t.version += 1;
            event(t, "reorder", before, ok.me.full_name, reason, {
              old_position: String(old),
              new_position: String(position(t)),
            });
            return HttpResponse.json(row(t));
          }
          default:
            return notFound(ok.lang);
        }
        t.version += 1;
        event(t, action.replace("-", "_"), before, ok.me.full_name, reason);
        return HttpResponse.json(row(t));
      }),
      http.post(`${api}/staff/visits/check-in/`, async ({ request }) => {
        await context.settle();
        const ok = staff(request, ["queue.operate"]);
        if ("error" in ok) return ok.error;
        const body = (await context.readJson(request)) ?? {};
        const booked = body.booking_id ? checkInMockBooking(str(body.booking_id)) : null;
        if (body.booking_id && !booked)
          return context.errorResponse(404, "not_found", "Not found.");
        if (booked) body.facility_patient_id = `booking-${str(body.booking_id)}`;
        const service = booked ? booked.service_id : str(body.service_id);
        const emergency = body.source === "emergency";
        if ((emergency || body.priority_class) && !str(body.priority_reason_code))
          return context.errorResponse(422, "business_rule_violation", "Give a reason.", {
            fields: { priority_reason_code: ["Give a reason."] },
          });
        const existing = db.tickets.find(
          (t) => t.visit_id === `fp-${str(body.facility_patient_id)}` && ACTIVE.includes(t.state),
        );
        if (existing)
          return HttpResponse.json({
            visit_id: existing.visit_id,
            created: false,
            late: existing.late,
            ticket: row(existing),
          });
        // Booked check-in (R6): inside slot + grace keeps the slot time; later is a walk-in.
        const late =
          booked !== null && Date.now() > Date.parse(booked.slot_starts_at) + GRACE_AFTER_MS;
        db.seq[service] = (db.seq[service] ?? 0) + 1;
        const prefix = service === SETUP_IDS.sPed ? "P" : "G";
        const ticket: MockTicket = {
          id: id(),
          visit_id: `fp-${str(body.facility_patient_id)}`,
          patient_id: id(),
          full_name: booked ? booked.name : "Walk-in patient",
          number: `${prefix}-${String(db.seq[service]).padStart(3, "0")}`,
          state: "waiting",
          stage: "consultation",
          service_id: service,
          display_name: booked
            ? `${booked.name.split(" ")[0]} ${booked.name.split(" ").at(-1)?.[0] ?? ""}.`
            : "New patient",
          age_years: null,
          sex: null,
          flags: emergency
            ? ["emergency"]
            : body.priority_class
              ? [`priority:${str(body.priority_class)}`]
              : [],
          priority_rank: emergency ? 0 : body.priority_class ? 2 : 3,
          arrival_at: now(),
          called_at: null,
          assigned_membership_id: null,
          service_point: null,
          step_out_until: null,
          position: null,
          slot_starts_at: booked && !late ? booked.slot_starts_at : null,
          late,
          is_remote: false,
          remote_arrival_claimed_at: null,
          remote_arrival_confirmed_at: null,
          reason_text: "",
          symptoms: [],
          allergies: [],
          version: 1,
          started_at: null,
          facility_id: FACILITIES.kigaliClinic.id,
          facility_name: FACILITIES.kigaliClinic.name,
          service_name_i18n: KIGALI_GENERAL_I18N,
          join_key: null,
        };
        db.tickets.push(ticket);
        event(ticket, "check_in", "", ok.me.full_name);
        return HttpResponse.json(
          { visit_id: ticket.visit_id, created: true, late, ticket: row(ticket) },
          { status: 201 },
        );
      }),
      http.get(`${api}/staff/visits/:visitId/`, async ({ request, params }) => {
        await context.settle();
        const ok = staff(request, ["queue.operate", "queue.call"]);
        if ("error" in ok) return ok.error;
        const tickets = db.tickets.filter((t) => t.visit_id === params.visitId);
        if (!tickets.length) return notFound(ok.lang);
        const first = tickets[0]!;
        return HttpResponse.json({
          id: first.visit_id,
          facility_patient_id: id(),
          display_name: first.full_name,
          source: first.flags.includes("emergency") ? "emergency" : "walk_in",
          status: "on_site",
          is_emergency: first.flags.includes("emergency"),
          priority_class: first.flags.find((f) => f.startsWith("priority:"))?.split(":")[1] ?? null,
          checked_in_at: first.arrival_at,
          tickets: tickets.map(row),
          events: db.events
            .filter((e) => tickets.some((t) => t.id === e.ticket_id))
            .map((e) => ({
              ...e,
              ticket_number: tickets.find((t) => t.id === e.ticket_id)!.number,
            })),
          // #207: a visit past the doctor has a follow-up in two weeks (demo data)
          follow_up: tickets.some((t) => ["lab", "payment", "pharmacy"].includes(t.stage))
            ? {
                due_on: new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10),
                service_id: first.service_id,
                starts_at: null,
                booking_code: "",
                doctor_name: "Dr. Jean Habimana",
              }
            : null,
        });
      }),
      http.get(`${api}/staff/duty-status/`, async ({ request }) => {
        await context.settle();
        const ok = staff(request, ["queue.call"]);
        if ("error" in ok) return ok.error;
        const me = MEMBERSHIP_BY_EMAIL[ok.me.email] ?? "unknown";
        return HttpResponse.json(
          db.duty.find((d) => d.membership_id === me) ?? {
            membership_id: me,
            full_name: ok.me.full_name,
            state: "off",
            service_point_id: null,
            service_point: null,
            until_at: null,
          },
        );
      }),
      http.put(`${api}/staff/duty-status/`, async ({ request }) => {
        await context.settle();
        const ok = staff(request, ["queue.call"]);
        if ("error" in ok) return ok.error;
        const body = (await context.readJson(request)) ?? {};
        const me = MEMBERSHIP_BY_EMAIL[ok.me.email] ?? "unknown";
        let row_ = db.duty.find((d) => d.membership_id === me);
        if (!row_) {
          row_ = {
            membership_id: me,
            full_name: ok.me.full_name,
            state: "off",
            service_point_id: null,
            service_point: null,
            until_at: null,
          };
          db.duty.push(row_);
        }
        row_.state = str(body.state) as DutyState;
        if (body.service_point_id) {
          row_.service_point_id = str(body.service_point_id);
          row_.service_point = row_.service_point_id === SETUP_IDS.pRoom2 ? "Room 2" : "Room 1";
        }
        row_.until_at = row_.state === "break" ? (body.until_at ? str(body.until_at) : null) : null;
        return HttpResponse.json(row_);
      }),
      http.get(`${api}/staff/queue/reorders/`, async ({ request }) => {
        await context.settle();
        const ok = staff(request, ["facility.configure"]);
        if ("error" in ok) return ok.error;
        const reviewed = new URL(request.url).searchParams.get("reviewed");
        const rows = db.events
          .filter((e) => e.action === "reorder")
          .filter((e) => reviewed === null || (reviewed === "true") === db.reviews.has(e.id))
          .map((e) => ({
            event_id: e.id,
            ticket_number: db.tickets.find((t) => t.id === e.ticket_id)?.number ?? "",
            actor_name: e.actor_name,
            reason_code: e.reason_code,
            reason_text: e.reason_text,
            old_position: e.metadata.old_position ?? null,
            new_position: e.metadata.new_position ?? null,
            occurred_at: e.occurred_at,
            reviewed: db.reviews.has(e.id),
          }));
        return HttpResponse.json({ results: rows });
      }),
      http.post(`${api}/staff/queue/reorders/:eventId/review/`, async ({ request, params }) => {
        await context.settle();
        const ok = staff(request, ["facility.configure"]);
        if ("error" in ok) return ok.error;
        db.reviews.add(str(params.eventId));
        return new HttpResponse(null, { status: 201 });
      }),
      http.get(`${api}/staff/display-links/`, async ({ request }) => {
        await context.settle();
        const ok = staff(request, ["facility.configure"]);
        if ("error" in ok) return ok.error;
        return HttpResponse.json({ results: db.links.map(({ token: _t, ...l }) => l) });
      }),
      http.post(`${api}/staff/display-links/`, async ({ request }) => {
        await context.settle();
        const ok = staff(request, ["facility.configure"]);
        if ("error" in ok) return ok.error;
        const body = (await context.readJson(request)) ?? {};
        const services = (body.service_ids as string[] | undefined) ?? [];
        if (!str(body.label).trim()) return fieldError(context, ok.lang, { label: "Required." });
        if (!services.length)
          return fieldError(context, ok.lang, { service_ids: "Choose at least one service." });
        const token = `display-${id()}`;
        const link = {
          id: id(),
          label: str(body.label),
          service_ids: services,
          revoked_at: null,
          last_seen_at: null,
          created_at: now(),
          token,
        };
        db.links.unshift(link);
        const { token: _t, ...out } = link;
        return HttpResponse.json({ link: out, token }, { status: 201 });
      }),
      http.post(`${api}/staff/display-links/:linkId/revoke/`, async ({ request, params }) => {
        await context.settle();
        const ok = staff(request, ["facility.configure"]);
        if ("error" in ok) return ok.error;
        const link = db.links.find((l) => l.id === params.linkId);
        if (!link) return notFound(ok.lang);
        link.revoked_at = now();
        const { token: _t, ...out } = link;
        return HttpResponse.json(out);
      }),
      http.get(`${api}/display/:token/`, async ({ request, params }) => {
        await context.settle();
        const lang = context.languageFrom(request);
        const link = db.links.find((l) => l.token === params.token && !l.revoked_at);
        if (!link) return notFound(lang);
        const names: Record<string, Record<string, string>> = {
          [SETUP_IDS.sGen]: {
            en: "General consultation",
            rw: "Kwisuzumisha rusange",
            fr: "Consultation générale",
          },
          [SETUP_IDS.sPed]: {
            en: "Child consultation",
            rw: "Kuvura abana",
            fr: "Consultation enfant",
          },
        };
        return HttpResponse.json(
          {
            facility_name: FACILITIES.kigaliClinic.name,
            services: link.service_ids.map((service_id) => ({
              service_id,
              name_i18n: names[service_id] ?? { en: "Service" },
              now_serving: db.tickets
                .filter(
                  (t) =>
                    t.service_id === service_id &&
                    (t.state === "called" || t.state === "in_service"),
                )
                .sort((a, b) => (b.called_at ?? "").localeCompare(a.called_at ?? ""))
                .map((t) => ({ number: t.number, service_point: t.service_point, state: t.state })),
              next: waiting(service_id)
                .slice(0, 5)
                .map((t) => t.number),
            })),
            updated_at: now(),
          },
          { headers: { "Cache-Control": "no-store" } },
        );
      }),
      http.get(`${api}/patient/visits/active/`, async ({ request }) => {
        await context.settle();
        const ok = patientSession(request);
        if ("error" in ok) return ok.error;
        const mine = new Set(accountPatients(ok.me).keys());
        const out = db.tickets
          .filter((t) => mine.has(t.patient_id) && ACTIVE.includes(t.state))
          .map(tracker);
        return HttpResponse.json({ results: reviewStates(out) });
      }),
      // B8 remote join (contract sprint-05 §3.2). The 11:00 cutoff is not simulated, so the mocks
      // behave the same at any time of day; a service without remote join answers 422.
      http.post(`${api}/patient/visits/remote-join/`, async ({ request }) => {
        await context.settle();
        const ok = patientSession(request);
        if ("error" in ok) return ok.error;
        const key = request.headers.get("Idempotency-Key");
        const replayed = key ? db.tickets.find((t) => t.join_key === key) : undefined;
        if (replayed) return HttpResponse.json(tracker(replayed));
        const body = (await context.readJson(request)) ?? {};
        const linked = accountPatients(ok.me).get(str(body.patient_id));
        const service = remoteJoinMockService(str(body.facility_slug), str(body.service_id));
        if (!linked || !service) return notFound(ok.lang);
        // a delegate can follow a visit but not join a queue for the patient (contract B8)
        if (linked.relationship === "delegate")
          return context.errorResponse(403, "permission_denied", s1("permissionDenied", ok.lang));
        const profile = { patient_id: str(body.patient_id), display_name: linked.name };
        if (!service.remote_join)
          return context.errorResponse(
            422,
            "remote_closed",
            "Joining from home is closed for this service today.",
          );
        const active = db.tickets.find(
          (t) =>
            t.patient_id === profile.patient_id &&
            t.facility_id === service.facility_id &&
            ACTIVE.includes(t.state),
        );
        if (active) return HttpResponse.json(tracker(active));
        db.seq[service.service_id] = (db.seq[service.service_id] ?? 0) + 1;
        const ticket: MockTicket = {
          id: id(),
          visit_id: id(),
          patient_id: profile.patient_id,
          full_name: profile.display_name,
          number: `${service.service_id === SETUP_IDS.sPed ? "P" : "G"}-${String(db.seq[service.service_id]).padStart(3, "0")}`,
          state: "waiting",
          stage: "consultation",
          service_id: service.service_id,
          display_name: profile.display_name,
          age_years: null,
          sex: null,
          flags: [],
          priority_rank: 3,
          arrival_at: now(),
          called_at: null,
          assigned_membership_id: null,
          service_point: null,
          step_out_until: null,
          position: null,
          slot_starts_at: null,
          late: false,
          is_remote: true,
          remote_arrival_claimed_at: null,
          remote_arrival_confirmed_at: null,
          reason_text: "",
          symptoms: [],
          allergies: [],
          version: 1,
          started_at: null,
          facility_id: service.facility_id,
          facility_name: service.facility_name,
          service_name_i18n: service.service_name_i18n,
          join_key: key,
        };
        db.tickets.push(ticket);
        event(ticket, "remote_join", "", null);
        return HttpResponse.json(tracker(ticket), { status: 201 });
      }),
      // B9 "I'm here": records the claim only; the ticket stays remote until reception confirms
      http.post(`${api}/patient/visits/:visitId/arrived/`, async ({ request, params }) => {
        await context.settle();
        const ok = patientSession(request);
        if ("error" in ok) return ok.error;
        const links = accountPatients(ok.me);
        const t = db.tickets.find(
          (x) =>
            x.visit_id === params.visitId && links.has(x.patient_id) && ACTIVE.includes(x.state),
        );
        if (!t) return notFound(ok.lang);
        if (links.get(t.patient_id)?.relationship === "delegate")
          return context.errorResponse(403, "permission_denied", s1("permissionDenied", ok.lang));
        if (!t.is_remote || t.remote_arrival_confirmed_at) return rule(context, ok.lang);
        if (!t.remote_arrival_claimed_at) {
          t.remote_arrival_claimed_at = now();
          t.version += 1;
          event(t, "remote_arrival_claimed", t.state, null);
        }
        return HttpResponse.json(tracker(t));
      }),
      http.post(`${api}/patient/visits/:visitId/cancel/`, async ({ request, params }) => {
        await context.settle();
        const lang = context.languageFrom(request);
        const result = context.authenticatedPatient(lang);
        if ("error" in result) return result.error;
        const mine = new Set(accountPatients(result.me).keys());
        const t = db.tickets.find((x) => x.visit_id === params.visitId && mine.has(x.patient_id));
        if (!t) return notFound(lang);
        if (t.state !== "waiting") return rule(context, lang);
        t.state = "cancelled";
        t.version += 1;
        return HttpResponse.json({ visit_id: t.visit_id });
      }),
      http.get(`${api}/patient/travel-times/:facilityId/`, async ({ request, params }) => {
        await context.settle();
        const result = context.authenticatedPatient(context.languageFrom(request));
        if ("error" in result) return result.error;
        return HttpResponse.json({ minutes: db.travel.get(str(params.facilityId)) ?? null });
      }),
      http.put(`${api}/patient/travel-times/:facilityId/`, async ({ request, params }) => {
        await context.settle();
        const lang = context.languageFrom(request);
        const result = context.authenticatedPatient(lang);
        if ("error" in result) return result.error;
        const body = (await context.readJson(request)) ?? {};
        const minutes = Number(body.minutes);
        if (!Number.isInteger(minutes) || minutes < 0 || minutes > 600)
          return fieldError(context, lang, { minutes: "Use 0 to 600 minutes." });
        db.travel.set(str(params.facilityId), minutes);
        return HttpResponse.json({ minutes });
      }),
    ],
  };
};
