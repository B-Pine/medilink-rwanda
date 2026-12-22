import type { PatientVisit } from "@medilink/api-client";

/** Reception confirms arrival; "I'm here" from the phone is only a claim (decision 2026-10). */
export function arrivalKey(visit: PatientVisit): "confirmed" | "claimed" | "notYet" {
  if (!visit.is_remote || visit.remote_arrival_confirmed_at) return "confirmed";
  return visit.remote_arrival_claimed_at ? "claimed" : "notYet";
}
