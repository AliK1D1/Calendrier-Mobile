/**
 * Import d'un fichier .ics depuis le téléphone : même lecture (`parseIcs`) et même
 * enregistrement (`confirmIcsImport`) que le site, avec un magasin Supabase au nom de la
 * personne connectée (RLS). Le fichier ne quitte jamais le téléphone : seuls les blocs gardés
 * sont enregistrés.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatInTimeZone } from "date-fns-tz";

import { dbErrorMessage } from "@/lib/actions";
import { fromBlockSpec } from "@/lib/db/convert";
import { type ConfirmResult, confirmIcsImport, type IcsStore, type PreviewResult, previewIcsImport } from "@/lib/import/icsImport";
import { TIME_ZONE } from "@/lib/scheduling/time";

export function supabaseIcsStore(supabase: SupabaseClient, userId: string): IcsStore {
  return {
    async countIcsBlocks() {
      const { count, error } = await supabase
        .from("busy_blocks")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", userId)
        .eq("source", "ics");
      if (error) return { ok: false, error: dbErrorMessage("Import .ics (compte)", error) };
      return { ok: true, value: count ?? 0 };
    },
    async createPlaces(places) {
      const rows = places.map((p) => ({ ...p, id: randomUuid(), owner_id: userId }));
      const { error } = await supabase.from("places").insert(rows);
      if (error) return { ok: false, error: dbErrorMessage("Import .ics (lieux)", error) };
      return { ok: true, value: rows.map((r) => r.id) };
    },
    async deletePlaces(ids) {
      const { error } = await supabase.from("places").delete().eq("owner_id", userId).in("id", ids);
      if (error) return { ok: false, error: dbErrorMessage("Import .ics (annulation)", error) };
      return { ok: true, value: undefined };
    },
    async insertIcsBlocks(blocks) {
      const { data, error } = await supabase
        .from("busy_blocks")
        .insert(blocks.map((b) => ({ ...fromBlockSpec(b), owner_id: userId, source: "ics" })))
        .select("created_at");
      const rows = data as { created_at: string }[] | null;
      if (error || !rows?.length) {
        return { ok: false, error: error ? dbErrorMessage("Import .ics (blocs)", error) : "Import des blocs." };
      }
      return { ok: true, value: { createdAt: rows[0].created_at } };
    },
    async deleteIcsBlocksBefore(createdAt) {
      const { data, error } = await supabase
        .from("busy_blocks")
        .delete()
        .eq("owner_id", userId)
        .eq("source", "ics")
        .lt("created_at", createdAt)
        .select("id");
      if (error) return { ok: false, error: dbErrorMessage("Import .ics (remplacement)", error) };
      return { ok: true, value: data?.length ?? 0 };
    },
  };
}

/** UUID v4 (l'import mobile ne crée pas de lieux, mais le magasin doit savoir le faire). */
function randomUuid(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** Aperçu d'un fichier déjà lu (texte) : n'écrit rien. */
export function previewIcsText(supabase: SupabaseClient, userId: string, text: string, size: number): Promise<PreviewResult> {
  const today = formatInTimeZone(new Date(), TIME_ZONE, "yyyy-MM-dd");
  return previewIcsImport(supabaseIcsStore(supabase, userId), { size, text: async () => text }, today);
}

export function confirmIcs(supabase: SupabaseClient, userId: string, input: unknown): Promise<ConfirmResult> {
  return confirmIcsImport(supabaseIcsStore(supabase, userId), input);
}
