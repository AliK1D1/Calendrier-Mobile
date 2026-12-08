/**
 * Choix des agendas Google et Outlook, et lieu de leurs événements (par titre), comme sur le
 * site (/profil et /horaire). La liste des agendas vient du site (/api/mobile/calendriers) ;
 * le lieu par titre passe par la fonction SQL `set_connector_place` (migration 0027), avec ma
 * session (RLS).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { type ActionResult, dbErrorMessage } from "@/lib/actions";
import {
  type ConnectorTitleGroup,
  groupConnectorTitles,
  validateConnectorPlaceChoice,
} from "@/lib/scheduling/connectorPlaces";

import type { Provider } from "./calendars";

/** Un agenda du compte Google ou Outlook. */
export interface AgendaOption {
  id: string;
  name: string;
  /** Agenda principal (Google) ou calendrier par défaut (Outlook). */
  main: boolean;
}

export interface AgendaList {
  calendars: AgendaOption[];
  /** Agendas lus aujourd'hui (vide : l'agenda principal). */
  current: string[];
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Lit la réponse de « calendars.list » sans lui faire confiance. */
export function parseAgendaList(raw: unknown): AgendaList {
  const r = isRecord(raw) ? raw : {};
  const calendars = (Array.isArray(r.calendars) ? r.calendars : []).filter(isRecord).flatMap((c) =>
    typeof c.id === "string" && c.id ? [{ id: c.id, name: typeof c.name === "string" && c.name ? c.name : c.id, main: c.main === true }] : [],
  );
  const ids = new Set(calendars.map((c) => c.id));
  const current = (Array.isArray(r.current) ? r.current : []).filter((x): x is string => typeof x === "string" && ids.has(x));
  return { calendars, current };
}

/** Agendas cochés au départ : ceux lus aujourd'hui, sinon le principal. */
export function initialAgendaChoice(list: AgendaList): string[] {
  if (list.current.length > 0) return list.current;
  const main = list.calendars.find((c) => c.main);
  return main ? [main.id] : [];
}

/** Coche ou décoche un agenda : plusieurs pour Google (20 au plus), un seul pour Outlook. */
export function toggleAgenda(provider: Provider, chosen: readonly string[], id: string): string[] {
  if (provider === "outlook") return [id];
  if (chosen.includes(id)) return chosen.filter((x) => x !== id);
  return chosen.length >= 20 ? [...chosen] : [...chosen, id];
}

/** Blocs de mon horaire, tels que lus dans la BD (colonnes utiles ici). */
export interface ConnectorRow {
  source: string | null;
  title: string;
  valid_from: string | null;
  place_id: string | null;
}

/** Titres Google et Outlook à venir, avec leur lieu (à choisir d'abord). */
export function connectorTitles(rows: readonly ConnectorRow[], today: string): ConnectorTitleGroup[] {
  return groupConnectorTitles(
    rows.map((r) => ({ source: r.source ?? "", title: r.title, validFrom: r.valid_from, placeId: r.place_id })),
    today,
  );
}

/** « Les événements “Chimie” ont lieu au cégep » ; lieu nul : retour à la maison par défaut. */
export async function setConnectorPlace(supabase: SupabaseClient, input: unknown): Promise<ActionResult> {
  const choice = validateConnectorPlaceChoice(input);
  if (!choice.ok) return choice;
  const { error } = await supabase.rpc("set_connector_place", {
    p_source: choice.value.source,
    p_title: choice.value.title,
    p_place_id: choice.value.placeId,
  });
  if (!error) return { ok: true };
  if (error.code === "PGRST202" || error.code === "42883") {
    return { ok: false, error: "Le choix des lieux n'est pas encore offert. Réessaie plus tard." };
  }
  if (error.code === "42501" && error.message.includes("Lieu introuvable")) return { ok: false, error: "Lieu introuvable." };
  return { ok: false, error: dbErrorMessage("Lieu d'agenda", error) };
}
