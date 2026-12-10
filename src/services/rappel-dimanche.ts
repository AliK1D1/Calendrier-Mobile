/**
 * Rappel du dimanche : calcule, sur ce téléphone et avec ma session (RLS), les moments libres
 * de mes groupes pour la semaine qui suit le prochain dimanche (même `searchGroupMeetups` que
 * « Quand on peut se voir »), puis programme les notifications locales (logique pure dans
 * src/features/rappelDimanche.ts). Aucun serveur ni compte Expo : ça marche aussi dans Expo Go.
 *
 * Appelé à la connexion et à chaque retour dans l'app (au plus toutes les 6 heures pour la même
 * semaine), et tout de suite quand on active le réglage.
 */
import "expo-sqlite/localStorage/install";

import type { SupabaseClient } from "@supabase/supabase-js";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import {
  CANAL_DIMANCHE,
  doitRecalculer,
  ecrireDernierCalcul,
  lireDernierCalcul,
  MAX_GROUPES_DIMANCHE,
  notificationsDimanche,
  prochainsDimanches,
  type ResultatGroupe,
  resumeDimanche,
  semaineApres,
} from "@/features/rappelDimanche";
import { getMyGroups } from "@/lib/groups/queries";
import { DEFAULT_BUFFER_MINUTES, MAX_PARTICIPANTS, searchGroupMeetups } from "@/lib/meetups/search";
import { supabaseMeetupStore } from "@/lib/meetups/supabaseStore";
import { EstimatedTravelProvider } from "@/lib/scheduling/travel";
import { locale, t } from "@/services/i18n";

import { annulerDimanches, permission, reglagesNotif } from "./notifications";

const CLE_DERNIER = "fc-dimanche-calcul";
/** Durée cherchée : une heure ensemble. */
const DUREE_MINUTES = 60;

const natif = Platform.OS === "ios" || Platform.OS === "android";
let enCours = false;

function lire(): string | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage.getItem(CLE_DERNIER);
  } catch {
    return null;
  }
}

function ecrire(valeur: string | null) {
  try {
    if (valeur === null) localStorage.removeItem(CLE_DERNIER);
    else localStorage.setItem(CLE_DERNIER, valeur);
  } catch {
    // Stockage indisponible : on recalculera à la prochaine ouverture.
  }
}

/** Moments de la semaine (lundi `debut` au dimanche) pour chacun de mes groupes. */
async function calculerGroupes(supabase: SupabaseClient, userId: string, debut: Date): Promise<ResultatGroupe[]> {
  const store = supabaseMeetupStore(supabase);
  const travel = new EstimatedTravelProvider();
  const groupes = (await getMyGroups(supabase, userId)).slice(0, MAX_GROUPES_DIMANCHE);
  const resultats: ResultatGroupe[] = [];
  for (const g of groupes) {
    const base: ResultatGroupe = { groupId: g.id, name: g.name, memberCount: g.memberCount, jours: 0, meilleur: null };
    if (g.memberCount < 2) {
      resultats.push(base);
      continue;
    }
    const membres = await store.memberIds(g.id);
    if (!membres.ok) {
      resultats.push(base);
      continue;
    }
    // Moi d'abord, puis les autres, au plus MAX_PARTICIPANTS (même limite que la recherche).
    const ids = [userId, ...membres.value.filter((id) => id !== userId)].slice(0, MAX_PARTICIPANTS);
    // « Cette semaine » vue du lundi à minuit : du lundi au dimanche de la semaine visée.
    const r = await searchGroupMeetups(
      store,
      { groupId: g.id, participantIds: ids, period: "this-week", durationMinutes: DUREE_MINUTES, bufferMinutes: DEFAULT_BUFFER_MINUTES },
      { userId, now: debut, travel, locale },
    );
    if (!r.ok) {
      resultats.push(base);
      continue;
    }
    const top = r.value.inPerson[0];
    resultats.push({
      ...base,
      jours: new Set(r.value.inPerson.map((p) => p.dayLabel)).size,
      meilleur: top ? { dayLabel: top.dayLabel, timeLabel: top.timeLabel, placeName: top.placeName } : null,
    });
  }
  return resultats;
}

/**
 * Recalcule et reprogramme les rappels du dimanche. Ne demande jamais la permission : sans elle
 * (ou réglage coupé), rien n'est programmé. `force` ignore le délai de 6 heures.
 */
export async function programmerDimanche(supabase: SupabaseClient, userId: string, force = false, now = new Date()): Promise<void> {
  if (!natif || enCours || !reglagesNotif().dimanche) return;
  const dimanches = prochainsDimanches(now);
  const vise = dimanches[0];
  if (!force && !doitRecalculer(lireDernierCalcul(lire()), vise.jour, now)) return;
  enCours = true;
  try {
    if (!(await permission(false))) return;
    const groupes = await calculerGroupes(supabase, userId, semaineApres(vise.jour).debut);
    const notifs = notificationsDimanche(dimanches, resumeDimanche(groupes, t.sunday), t.sunday);
    await annulerDimanches();
    for (const n of notifs) {
      await Notifications.scheduleNotificationAsync({
        identifier: n.id,
        content: { title: n.title, body: n.body, data: n.data },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: n.at, channelId: CANAL_DIMANCHE },
      });
    }
    ecrire(ecrireDernierCalcul(vise.jour, now));
  } catch (e) {
    console.error("Rappel du dimanche :", e);
  } finally {
    enCours = false;
  }
}
