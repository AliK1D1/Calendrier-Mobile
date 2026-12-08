/**
 * Disponibilités ponctuelles (« ce samedi, je suis libre de 13 h à 18 h ») : mêmes lectures et
 * écritures que /horaire sur le site (table availability_slots, RLS : seulement les miennes).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { type ActionResult, dbErrorMessage } from "@/lib/actions";
import { toHHmm } from "@/lib/db/convert";
import type { Locale } from "@/lib/i18n/config";
import { availabilityLabel, validateAvailabilityForm } from "@/lib/scheduling/oneOffAvailability";
import { formatClock, parseClock, shiftDay } from "@/lib/scheduling/weeklyBlocks";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AvailabilityRow {
  id: string;
  day: string;
  start_time: string;
  end_time: string;
  note: string;
}

/** Une disponibilité prête à afficher. */
export interface AvailabilityItem {
  id: string;
  day: string;
  /** « 13 h – 18 h » */
  timeLabel: string;
  note: string;
}

/** Dernier jour permis pour une disponibilité (un an, comme le site et la BD). */
export const lastAvailabilityDay = (today: string): string => shiftDay(today, 365);

/** Lignes de la BD → éléments à afficher, du plus proche au plus lointain, à partir d'aujourd'hui. */
export function availabilityItems(rows: readonly AvailabilityRow[], today: string, locale: Locale = "fr"): AvailabilityItem[] {
  return rows
    .filter((r) => r.day >= today)
    .map((r) => ({
      id: r.id,
      day: r.day,
      start: parseClock(toHHmm(r.start_time)) ?? 0,
      end: parseClock(toHHmm(r.end_time)) ?? 0,
      note: r.note,
    }))
    .sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start)
    .map((r) => ({ id: r.id, day: r.day, timeLabel: availabilityLabel(r.start, r.end, locale), note: r.note }));
}

export async function loadAvailabilities(supabase: SupabaseClient, userId: string, today: string): Promise<AvailabilityRow[]> {
  const { data, error } = await supabase
    .from("availability_slots")
    .select("id, day, start_time, end_time, note")
    .eq("owner_id", userId)
    .gte("day", today)
    .order("day")
    .order("start_time")
    .returns<AvailabilityRow[]>();
  if (error) throw new Error(dbErrorMessage("Disponibilités", error));
  return data ?? [];
}

/** Ajoute une disponibilité (`{ day, start, end, note }`, heures « HH:mm »). */
export async function addAvailability(
  supabase: SupabaseClient,
  userId: string,
  input: unknown,
  today: string,
): Promise<ActionResult> {
  const form = validateAvailabilityForm(input, today, lastAvailabilityDay(today));
  if (!form.ok) return form;
  const { error } = await supabase.from("availability_slots").insert({
    owner_id: userId,
    day: form.value.day,
    start_time: formatClock(form.value.startMinute),
    end_time: formatClock(form.value.endMinute),
    note: form.value.note,
  });
  return error ? { ok: false, error: dbErrorMessage("Ajout de disponibilité", error) } : { ok: true };
}

export async function deleteAvailability(supabase: SupabaseClient, userId: string, id: string): Promise<ActionResult> {
  if (!UUID.test(id)) return { ok: false, error: "Disponibilité introuvable." };
  const { data, error } = await supabase
    .from("availability_slots")
    .delete()
    .eq("id", id.toLowerCase())
    .eq("owner_id", userId)
    .select("id");
  if (error) return { ok: false, error: dbErrorMessage("Suppression de disponibilité", error) };
  return data?.length ? { ok: true } : { ok: false, error: "Disponibilité introuvable." };
}
