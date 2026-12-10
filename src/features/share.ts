/**
 * Segment M27 : texte de la carte « moment trouvé » à coller dans la conversation de groupe
 * (même texte que le bouton « Partager » du site). Fonction pure.
 */
import type { Locale } from "@/lib/i18n/config";
import { getMessages } from "@/lib/i18n/messages";
import type { PlanView } from "@/lib/plans/view";

export function planShareMessage(
  plan: Pick<PlanView, "title" | "dayLabel" | "timeLabel" | "where">,
  url: string,
  locale: Locale = "fr",
): string {
  const day = plan.dayLabel.charAt(0).toUpperCase() + plan.dayLabel.slice(1);
  return getMessages(locale).plans.share.message(plan.title, `${day}, ${plan.timeLabel}`, plan.where, url);
}
