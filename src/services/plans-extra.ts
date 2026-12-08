/**
 * Ce que /plans du site ajoute aux plans : l'heure de départ (calculée par le site, qui garde
 * les clés de trajets) et les plans « à revoir » (calculés ici, avec ma session).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { parseLeaveByMap } from "@/features/leaveBy";
import type { LeaveByView } from "@/lib/plans/leaveBy";
import { addPlanReview } from "@/lib/plans/reviewQueries";
import type { PlanView } from "@/lib/plans/view";
import { locale } from "@/services/i18n";
import { SITE_URL } from "@/services/site";

/** Plans « à revoir » : quelqu'un qui y va a maintenant autre chose à ce moment-là. */
export async function withReviews(supabase: SupabaseClient, userId: string, views: PlanView[]): Promise<PlanView[]> {
  try {
    return await addPlanReview(supabase, userId, views, new Date(), locale);
  } catch {
    return views;
  }
}

/** Heures de départ de mes prochains plans ; vide si le site ne répond pas (rien ne casse). */
export async function fetchLeaveBy(supabase: SupabaseClient): Promise<Map<string, LeaveByView>> {
  const { data } = await supabase.auth.getSession();
  const access = data.session?.access_token;
  if (!access) return new Map();
  try {
    const res = await fetch(`${SITE_URL}/api/mobile/depart?locale=${locale}`, {
      headers: { Authorization: `Bearer ${access}` },
    });
    if (!res.ok) return new Map();
    return parseLeaveByMap(await res.json());
  } catch {
    return new Map();
  }
}
