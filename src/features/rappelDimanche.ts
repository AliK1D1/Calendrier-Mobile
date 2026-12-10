/**
 * Rappel du dimanche : logique pure (aucun module natif ici), testée dans
 * __tests__/rappelDimanche.test.ts. Les appels à expo-notifications et le calcul des moments
 * (même `searchGroupMeetups` que le site, avec ma session) sont dans
 * src/services/rappel-dimanche.ts.
 *
 * Chaque dimanche à 17 h (heure de Montréal), une notification locale résume les moments libres
 * de mes groupes pour la semaine qui suit (lundi au dimanche). Le premier dimanche a le vrai
 * résumé ; les 3 suivants, un texte général (au cas où je n'ouvre pas l'app d'ici là). Tout est
 * recalculé à chaque ouverture de l'app (au plus toutes les 6 heures).
 */
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

import type { Messages } from "@/lib/i18n/messages";
import { TIME_ZONE } from "@/lib/scheduling/time";
import { shiftDay } from "@/lib/scheduling/weeklyBlocks";

/** Canal Android du rappel du dimanche. */
export const CANAL_DIMANCHE = "dimanche";
/** Préfixe des identifiants de notification (pour les retirer sans toucher aux autres). */
export const PREFIXE_DIMANCHE = "dimanche-";
/** Heure locale du rappel. */
export const HEURE_DIMANCHE = 17;
/** Dimanches programmés d'avance (le premier avec le résumé, les autres en texte général). */
export const NB_DIMANCHES = 4;
/** Au plus ce nombre de groupes calculés (les plus anciens d'abord). */
export const MAX_GROUPES_DIMANCHE = 5;
/** Recalcul au plus toutes les 6 heures pour la même semaine. */
const DELAI_RECALCUL_MS = 6 * 3_600_000;

/** Les `n` prochains dimanches à `heure` h (Montréal), strictement après `now`. */
export function prochainsDimanches(now: Date, n: number = NB_DIMANCHES, heure: number = HEURE_DIMANCHE): { jour: string; at: Date }[] {
  const aujourdhui = formatInTimeZone(now, TIME_ZONE, "yyyy-MM-dd");
  const isoJour = Number(formatInTimeZone(now, TIME_ZONE, "i")); // 1 = lundi … 7 = dimanche
  let jour = shiftDay(aujourdhui, 7 - isoJour);
  const hh = String(heure).padStart(2, "0");
  const resultat: { jour: string; at: Date }[] = [];
  while (resultat.length < n) {
    const at = fromZonedTime(`${jour}T${hh}:00:00`, TIME_ZONE);
    if (at.getTime() > now.getTime()) resultat.push({ jour, at });
    jour = shiftDay(jour, 7);
  }
  return resultat;
}

/** Lundi qui suit un dimanche (« yyyy-MM-dd »), et son début (minuit, Montréal). */
export function semaineApres(dimanche: string): { lundi: string; debut: Date } {
  const lundi = shiftDay(dimanche, 1);
  return { lundi, debut: fromZonedTime(`${lundi}T00:00:00`, TIME_ZONE) };
}

/** Ce qu'il faut d'un groupe pour le résumé. */
export interface ResultatGroupe {
  groupId: string;
  name: string;
  memberCount: number;
  /** Jours de la semaine avec au moins un moment en personne (0 si aucun). */
  jours: number;
  /** Meilleur moment en personne, ou `null`. */
  meilleur: { dayLabel: string; timeLabel: string; placeName: string | null } | null;
}

export interface ResumeDimanche {
  title: string;
  body: string;
  /** Groupe à ouvrir quand on touche la notification (`null` : l'onglet Groupes). */
  groupId: string | null;
}

/**
 * Résumé de la semaine, ou `null` si je n'ai aucun groupe (pas de rappel du tout).
 * - un groupe a des moments : celui qui en a le plus (jours), son meilleur moment, et combien
 *   d'autres groupes en ont ;
 * - j'ai des groupes à 2 ou plus, sans moment : « pas encore de moment » ;
 * - seulement des groupes où je suis seul·e : inviter sa gang.
 */
export function resumeDimanche(groupes: readonly ResultatGroupe[], t: Messages["sunday"]): ResumeDimanche | null {
  if (groupes.length === 0) return null;
  const avecMoments = groupes.filter((g) => g.jours > 0);
  if (avecMoments.length > 0) {
    const top = avecMoments.reduce((a, b) => (b.jours > a.jours ? b : a));
    const parts = [t.days(top.name, top.jours)];
    if (top.meilleur) parts.push(t.best(top.meilleur.dayLabel, top.meilleur.timeLabel, top.meilleur.placeName));
    if (avecMoments.length > 1) parts.push(t.otherGroups(avecMoments.length - 1));
    return { title: t.title, body: parts.join(" "), groupId: top.groupId };
  }
  const aPlusieurs = groupes.find((g) => g.memberCount >= 2);
  if (aPlusieurs) return { title: t.title, body: t.none, groupId: aPlusieurs.groupId };
  return { title: t.title, body: t.alone(groupes[0].name), groupId: groupes[0].groupId };
}

export interface NotifDimanche {
  id: string;
  at: Date;
  title: string;
  body: string;
  data: { url: string; kind: "dimanche" };
}

/** Notifications à programmer : le résumé au premier dimanche, le texte général ensuite. */
export function notificationsDimanche(
  dimanches: readonly { jour: string; at: Date }[],
  resume: ResumeDimanche | null,
  t: Messages["sunday"],
): NotifDimanche[] {
  if (!resume) return [];
  return dimanches.map((d, i) => {
    const premier = i === 0;
    const groupe = premier ? resume.groupId : null;
    return {
      id: `${PREFIXE_DIMANCHE}${d.jour}`,
      at: d.at,
      title: resume.title,
      body: premier ? resume.body : t.generic,
      data: { url: groupe ? `/groupe/${groupe}` : "/groupes", kind: "dimanche" },
    };
  });
}

/** Faut-il recalculer ? Oui si la semaine visée a changé ou si le dernier calcul date de 6 h. */
export function doitRecalculer(dernier: { jour: string; at: number } | null, jourVise: string, now: Date): boolean {
  if (!dernier || dernier.jour !== jourVise) return true;
  return now.getTime() - dernier.at >= DELAI_RECALCUL_MS || now.getTime() < dernier.at;
}

/** Lit la trace du dernier calcul (gardée en texte sur le téléphone). */
export function lireDernierCalcul(valeur: string | null): { jour: string; at: number } | null {
  if (!valeur) return null;
  const m = /^(\d{4}-\d{2}-\d{2})@(\d+)$/.exec(valeur);
  return m ? { jour: m[1], at: Number(m[2]) } : null;
}

export function ecrireDernierCalcul(jour: string, now: Date): string {
  return `${jour}@${now.getTime()}`;
}
