/**
 * Écritures faites depuis l'app : les MÊMES fonctions SQL que les actions serveur du site
 * (create_group, join_group_by_code, respond_to_meetup, cancel_meetup), appelées avec la
 * session de la personne connectée, donc soumises à la RLS.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { type ActionResult, dbErrorMessage } from "@/lib/actions";
import { reportRpcArgs, validateReport } from "@/lib/groups/report";
import { normalizeInviteCode, validateGroupName, validateUuid } from "@/lib/groups/validation";
import { isShareToken, shareUrl } from "@/lib/plans/share";

export type IdResult = { ok: true; id: string } | { ok: false; error: string };

/** Message d'une erreur des fonctions de plans (même règle que le site). */
export function planError(context: string, error: { code?: string; message: string }): string {
  if (error.code === "54000" && /blocs/.test(error.message)) {
    return "Ton horaire est plein (1000 blocs au maximum) : supprime des blocs dans Mon horaire, puis réessaie.";
  }
  const own =
    error.code === "22023" ||
    error.code === "54000" ||
    error.code === "P0002" ||
    (error.code === "42501" && !/permission denied|row-level security/i.test(error.message));
  if (own) return error.message;
  return dbErrorMessage(context, error);
}

export async function createGroup(supabase: SupabaseClient, name: string): Promise<IdResult> {
  const groupName = validateGroupName(name);
  if (!groupName.ok) return groupName;
  const { data, error } = await supabase.rpc("create_group", { group_name: groupName.value });
  if (error) return { ok: false, error: dbErrorMessage("Création du groupe", error) };
  if (typeof data !== "string") return { ok: false, error: "La création du groupe n'a pas fonctionné." };
  return { ok: true, id: data };
}

export async function joinGroup(supabase: SupabaseClient, code: string): Promise<IdResult> {
  const invite = normalizeInviteCode(code);
  if (!invite.ok) return invite;
  const { data, error } = await supabase.rpc("join_group_by_code", { code: invite.value });
  if (error) {
    if (error.code === "P0002") {
      return { ok: false, error: "Ce lien d'invitation n'est plus valide. Demande un nouveau lien." };
    }
    return { ok: false, error: dbErrorMessage("Rejoindre le groupe", error) };
  }
  if (typeof data !== "string") return { ok: false, error: "Impossible de rejoindre ce groupe." };
  return { ok: true, id: data };
}

export async function respondToPlan(
  supabase: SupabaseClient,
  planId: string,
  accept: boolean,
): Promise<ActionResult> {
  const pid = validateUuid(planId, "Plan introuvable.");
  if (!pid.ok) return pid;
  const { error } = await supabase.rpc("respond_to_meetup", { p_plan: pid.value, p_accept: accept });
  return error ? { ok: false, error: planError("Répondre au plan", error) } : { ok: true };
}

export async function cancelPlan(supabase: SupabaseClient, planId: string): Promise<ActionResult> {
  const pid = validateUuid(planId, "Plan introuvable.");
  if (!pid.ok) return pid;
  const { error } = await supabase.rpc("cancel_meetup", { p_plan: pid.value });
  return error ? { ok: false, error: planError("Annuler le plan", error) } : { ok: true };
}

export type ShareResult = { ok: true; url: string } | { ok: false; error: string };

/**
 * Segment M27 (site : segment 26) : crée ou redonne le lien public du plan (`share_meetup`),
 * à coller dans la conversation de groupe. `siteUrl` : adresse du site, sans « / » final.
 */
export async function sharePlan(supabase: SupabaseClient, planId: string, siteUrl: string): Promise<ShareResult> {
  const pid = validateUuid(planId, "Plan introuvable.");
  if (!pid.ok) return pid;
  const { data, error } = await supabase.rpc("share_meetup", { p_plan: pid.value });
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") {
      return {
        ok: false,
        error: "La base de données n'est pas à jour : applique supabase/migration-0030.sql (voir README).",
      };
    }
    return { ok: false, error: planError("Partager le plan", error) };
  }
  if (!isShareToken(data)) return { ok: false, error: "Le partage n'a pas fonctionné. Réessaie." };
  return { ok: true, url: shareUrl(siteUrl, data) };
}

/** Arrête le partage : le lien ne marche plus et les réponses sans compte sont effacées. */
export async function stopSharingPlan(supabase: SupabaseClient, planId: string): Promise<ActionResult> {
  const pid = validateUuid(planId, "Plan introuvable.");
  if (!pid.ok) return pid;
  const { error } = await supabase.rpc("stop_sharing_meetup", { p_plan: pid.value });
  return error ? { ok: false, error: planError("Arrêter le partage", error) } : { ok: true };
}

/** Je quitte le groupe (s'il ne reste personne, il est supprimé). Même requête que le site. */
export async function leaveGroup(supabase: SupabaseClient, userId: string, groupId: string): Promise<ActionResult> {
  const gid = validateUuid(groupId);
  if (!gid.ok) return gid;
  const { data, error } = await supabase
    .from("group_members")
    .delete()
    .eq("group_id", gid.value)
    .eq("user_id", userId)
    .select("user_id");
  if (error) return { ok: false, error: dbErrorMessage("Quitter le groupe", error) };
  if (!data?.length) return { ok: false, error: "Tu ne fais pas partie de ce groupe." };
  return { ok: true };
}

/** Admin : retire un autre membre (la RLS refuse si je ne suis pas admin). */
export async function removeMember(
  supabase: SupabaseClient,
  myId: string,
  groupId: string,
  memberId: string,
): Promise<ActionResult> {
  const gid = validateUuid(groupId);
  if (!gid.ok) return gid;
  const uid = validateUuid(memberId, "Membre introuvable.");
  if (!uid.ok) return uid;
  if (uid.value === myId) return { ok: false, error: "Pour partir, utilise « Quitter le groupe »." };
  const { data, error } = await supabase
    .from("group_members")
    .delete()
    .eq("group_id", gid.value)
    .eq("user_id", uid.value)
    .select("user_id");
  if (error) return { ok: false, error: dbErrorMessage("Retirer le membre", error) };
  if (!data?.length) return { ok: false, error: "Seul un admin du groupe peut retirer un membre." };
  return { ok: true };
}

export type CodeResult = { ok: true; code: string } | { ok: false; error: string };

/** Admin : remplace le code d'invitation (l'ancien lien cesse de marcher). */
export async function regenerateInviteCode(supabase: SupabaseClient, groupId: string): Promise<CodeResult> {
  const gid = validateUuid(groupId);
  if (!gid.ok) return gid;
  const { data, error } = await supabase.rpc("regenerate_invite_code", { gid: gid.value });
  if (error) return { ok: false, error: dbErrorMessage("Nouveau lien d'invitation", error) };
  if (typeof data !== "string") return { ok: false, error: "Groupe introuvable." };
  return { ok: true, code: data };
}

/** Signale un membre à l'équipe Freecrew (fonction SQL `report_user`, migration 0029). */
export async function reportMember(supabase: SupabaseClient, myId: string, input: unknown): Promise<ActionResult> {
  const report = validateReport(input, myId);
  if (!report.ok) return report;
  const { error } = await supabase.rpc("report_user", reportRpcArgs(report.value));
  if (!error) return { ok: true };
  // Messages de la fonction SQL (raison, doublon, limite) : affichés tels quels.
  if (["22023", "54000", "P0002"].includes(error.code ?? "")) return { ok: false, error: error.message };
  return { ok: false, error: dbErrorMessage("Signaler", error) };
}
