/**
 * « Pars de … à HH:MM » : réponse du site (/api/mobile/depart), lue sans lui faire confiance.
 * Le site garde les clés de l'API de trajets ; l'app reçoit le résultat déjà en mots.
 */
import type { LeaveByView } from "@/lib/plans/leaveBy";
import type { TravelMode } from "@/lib/scheduling/types";

const MODES: readonly TravelMode[] = ["walk", "bike", "transit", "car"];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
const textOrNull = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

function leaveByOf(raw: unknown): LeaveByView | null {
  if (!isRecord(raw)) return null;
  const main = textOrNull(raw.main);
  const mode = MODES.find((m) => m === raw.mode);
  if (!main || !mode) return null;
  return {
    mode,
    main,
    detail: textOrNull(raw.detail),
    transit: textOrNull(raw.transit),
    warning: textOrNull(raw.warning),
    urgent: textOrNull(raw.urgent),
    note: textOrNull(raw.note),
    leaveAt: textOrNull(raw.leaveAt),
    lateMinutes: typeof raw.lateMinutes === "number" && Number.isFinite(raw.lateMinutes) ? raw.lateMinutes : 0,
  };
}

/** `{ leaveBy: { [planId]: LeaveByView } }` → table par plan (les entrées invalides sont ignorées). */
export function parseLeaveByMap(raw: unknown): Map<string, LeaveByView> {
  const out = new Map<string, LeaveByView>();
  const all = isRecord(raw) && isRecord(raw.leaveBy) ? raw.leaveBy : {};
  for (const [id, value] of Object.entries(all)) {
    const lb = leaveByOf(value);
    if (lb) out.set(id, lb);
  }
  return out;
}
