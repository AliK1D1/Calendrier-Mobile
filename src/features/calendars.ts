/**
 * « Mes agendas » dans l'app : état renvoyé par le site (/api/mobile/calendriers), message au
 * retour de Google ou de Microsoft, et confirmation d'un import .ics (fonctions pures, testées).
 */
import type { IcsConfirmInput, PlaceChoice } from "@/lib/import/icsImport";
import type { IcsPreview } from "@/lib/import/ics";
import { getMessages } from "@/lib/i18n/messages";

const tp = getMessages("fr").profile;

export type Provider = "google" | "outlook";

export interface ConnectorView {
  configured: boolean;
  /** Base pas à jour (table absente). */
  absent: boolean;
  connected: boolean;
  accountEmail: string;
  /** Google : nombre d'agendas choisis ; Outlook : nom du calendrier. */
  detail: string;
  lastSyncedAt: string | null;
  lastSyncError: string;
}

export interface SubscriptionView {
  id: string;
  kind: "ics" | "outlook";
  name: string;
  source: string;
  countsAsBusy: boolean;
  lastSyncedAt: string | null;
  lastSyncError: string;
}

export interface CalendarsView {
  google: ConnectorView;
  outlook: ConnectorView;
  subscriptions: SubscriptionView[];
  subscriptionsAbsent: boolean;
  maxSubscriptions: number;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strOrNull = (v: unknown): string | null => (typeof v === "string" ? v : null);

function connector(raw: unknown, provider: Provider): ConnectorView {
  const r = isRecord(raw) ? raw : {};
  const status = r.status;
  const s = isRecord(status) ? status : null;
  let detail = "";
  if (s && provider === "google") {
    const n = typeof s.calendarCount === "number" ? s.calendarCount : 0;
    detail = n === 0 ? tp.google.defaultCalendars : tp.google.calendarCount(n);
  } else if (s) {
    detail = str(s.calendarName) || tp.outlook.mainCalendar;
  }
  return {
    configured: r.configured === true,
    absent: status === "absent",
    connected: s !== null,
    accountEmail: s ? str(s.accountEmail) : "",
    detail,
    lastSyncedAt: s ? strOrNull(s.lastSyncedAt) : null,
    lastSyncError: s ? str(s.lastSyncError) : "",
  };
}

/** Lit la réponse du site sans lui faire confiance : un champ manquant devient vide. */
export function parseCalendarsView(raw: unknown): CalendarsView {
  const r = isRecord(raw) ? raw : {};
  const subs = Array.isArray(r.subscriptions) ? r.subscriptions : [];
  return {
    google: connector(r.google, "google"),
    outlook: connector(r.outlook, "outlook"),
    subscriptionsAbsent: r.subscriptions === "absent",
    maxSubscriptions: typeof r.maxSubscriptions === "number" ? r.maxSubscriptions : 10,
    subscriptions: subs.filter(isRecord).flatMap((s) => {
      const id = str(s.id);
      if (!id) return [];
      return [
        {
          id,
          kind: s.kind === "outlook" ? ("outlook" as const) : ("ics" as const),
          name: str(s.name),
          source: str(s.source),
          countsAsBusy: s.countsAsBusy === true,
          lastSyncedAt: strOrNull(s.lastSyncedAt),
          lastSyncError: str(s.lastSyncError),
        },
      ];
    }),
  };
}

/**
 * Message au retour de la connexion (adresse `freecrew://calendriers?google=connecte`).
 * `null` si l'adresse ne porte pas de résultat connu.
 */
export function connectReturnMessage(url: string, provider: Provider): { ok: boolean; text: string } | null {
  const m = new RegExp(`[?&]${provider}=([a-z-]+)`).exec(url);
  if (!m) return null;
  const texts = provider === "google" ? tp.google.returns : tp.outlook.returns;
  if (!Object.hasOwn(texts, m[1])) return null;
  return { ok: m[1] === "connecte" || m[1] === "connecte-erreur", text: texts[m[1]] };
}

/**
 * Confirmation d'un import : tous les blocs de l'aperçu, et le lieu choisi pour chaque texte
 * « LOCATION » (maison par défaut). Le site et la base revérifient tout.
 */
export function icsConfirmInput(preview: IcsPreview, choices: Readonly<Record<string, string | null>>): IcsConfirmInput {
  return {
    blocks: preview.blocks.map((b) => ({
      title: b.title,
      startMinute: b.startMinute,
      endMinute: b.endMinute,
      weekday: b.weekday,
      validFrom: b.validFrom,
      validUntil: b.validUntil,
      locationText: b.locationText,
    })),
    places: preview.locations.map((locationText) => {
      const id = choices[locationText] ?? null;
      const choice: PlaceChoice = id ? { kind: "place", id } : { kind: "home" };
      return { locationText, choice };
    }),
  };
}

/** Résumé après un import réussi (mêmes textes que le site). */
export function icsDoneText(r: { imported: number; replaced: number; placesCreated: number }): string {
  const ti = getMessages("fr").schedule.ics;
  const parts = [ti.imported(r.imported)];
  if (r.replaced > 0) parts.push(ti.replaced(r.replaced));
  if (r.placesCreated > 0) parts.push(ti.placesCreated(r.placesCreated));
  return ti.done(parts.join(", "));
}
