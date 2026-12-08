/**
 * Appels à l'API du site pour les agendas (Google, Outlook, calendriers abonnés). Les jetons
 * de Google et de Microsoft restent sur le serveur : l'app envoie seulement son jeton d'accès
 * Supabase, et le site agit à son nom (RLS).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { SITE_URL } from "@/services/site";

const ENDPOINT = `${SITE_URL}/api/mobile/calendriers`;

export type ApiResult = { ok: true; text?: string; url?: string } | { ok: false; error: string };

async function token(supabase: SupabaseClient): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

/** État des agendas (réponse brute, à lire avec parseCalendarsView). */
export async function fetchCalendars(supabase: SupabaseClient): Promise<unknown> {
  const access = await token(supabase);
  if (!access) throw new Error("Connecte-toi pour continuer.");
  const res = await fetch(ENDPOINT, { headers: { Authorization: `Bearer ${access}` } });
  if (res.status === 404) throw new Error("Le site n'est pas encore à jour. Réessaie plus tard.");
  if (!res.ok) throw new Error(res.status === 429 ? "Trop de demandes. Attends une minute." : "Lecture impossible. Réessaie.");
  return res.json();
}

/** Une action (connecter, synchroniser, ajouter un calendrier…). */
export async function calendarsAction(supabase: SupabaseClient, body: Record<string, unknown>): Promise<ApiResult> {
  const access = await token(supabase);
  if (!access) return { ok: false, error: "Connecte-toi pour continuer." };
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => null)) as ApiResult | null;
    if (json && typeof json === "object" && "ok" in json) return json;
    return { ok: false, error: "Le site n'a pas répondu. Réessaie." };
  } catch {
    return { ok: false, error: "Pas de connexion Internet. Réessaie." };
  }
}
