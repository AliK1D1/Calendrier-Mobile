/**
 * Textes de l'app : les mêmes messages que le site (src/lib/i18n/messages), en français ou en
 * anglais. La langue choisie (Profil) est gardée sur ce téléphone, dans le localStorage
 * d'expo-sqlite, lisible tout de suite au démarrage ; la changer recharge l'app.
 */
import "expo-sqlite/localStorage/install";

import * as Updates from "expo-updates";
import { DevSettings } from "react-native";

import { type Locale, resolveLocale } from "@/lib/i18n/config";
import { getMessages } from "@/lib/i18n/messages";

/** Même nom que le cookie du site. */
const CLE_LANGUE = "langue";

function lireLangue(): Locale {
  try {
    return resolveLocale(typeof localStorage === "undefined" ? null : localStorage.getItem(CLE_LANGUE));
  } catch {
    return resolveLocale(null);
  }
}

export const locale: Locale = lireLangue();
export const t = getMessages(locale);

/** Change la langue, puis recharge l'app pour que tous les écrans la prennent. */
export async function choisirLangue(next: Locale): Promise<void> {
  if (next === locale) return;
  try {
    localStorage.setItem(CLE_LANGUE, next);
  } catch {
    return;
  }
  if (__DEV__) {
    DevSettings.reload();
    return;
  }
  try {
    await Updates.reloadAsync();
  } catch {
    DevSettings.reload();
  }
}
