/**
 * « Supprimer mon compte » (App Store 5.1.1 (v), Loi 25) : même fonction SQL que le site
 * (`delete_my_account`, migration 0026 du site), avec ma session. Elle efface tout de suite le
 * compte et toutes ses données ; on retire ensuite la session de ce téléphone seulement (le
 * compte n'existe plus, inutile d'appeler le serveur). L'app revient alors à l'écran de connexion.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { dbErrorMessage } from "@/lib/actions";

export type Result = { ok: true } | { ok: false; error: string };

export const DELETE_ACCOUNT_TEXT = {
  title: "Supprimer mon compte",
  footer:
    "Efface pour de bon ton compte et toutes tes données, tout de suite : horaire, lieux, échéances, préférences, connexions Outlook et Google, calendriers en ligne et plans que tu as proposés. Tu quittes tes groupes ; un groupe que tu as créé reste à ses autres membres.",
  confirmTitle: "Supprimer ton compte pour de bon ?",
  confirmBody:
    "Toutes tes données seront effacées tout de suite : horaire, lieux, échéances, connexions et plans que tu as proposés. Tu quittes tes groupes. On ne peut pas revenir en arrière.",
  deleting: "Suppression…",
  done: "Ton compte et toutes tes données ont été supprimés.",
  failed: "La suppression du compte n'a pas fonctionné. Réessaie.",
} as const;

export async function deleteMyAccount(supabase: SupabaseClient): Promise<Result> {
  const { error } = await supabase.rpc("delete_my_account");
  if (error) {
    const msg = dbErrorMessage("Suppression du compte", error);
    return { ok: false, error: msg.startsWith("La base de données n'est pas à jour") ? msg : DELETE_ACCOUNT_TEXT.failed };
  }
  await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  return { ok: true };
}
