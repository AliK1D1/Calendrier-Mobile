/**
 * Branché une fois dans la mise en page racine, quand on est connecté :
 * - réinscrit ce téléphone aux notifications poussées (si la personne les a activées) ;
 * - recalcule le rappel du dimanche à la connexion, puis à chaque retour dans l'app ;
 * - toucher une notification ouvre l'écran prévu (Plans), seulement parmi les écrans permis.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { useEffect, useRef } from "react";
import { AppState } from "react-native";

import { routeDeNotification } from "@/features/notifications";

import { rafraichirPush } from "./notifications";
import { programmerDimanche } from "./rappel-dimanche";

export function useNotifications(supabase: SupabaseClient | null, userId: string | null): void {
  useEffect(() => {
    if (supabase && userId) void rafraichirPush(supabase);
  }, [supabase, userId]);

  useEffect(() => {
    if (!supabase || !userId) return;
    // Connexion (ou autre compte) : tout de suite ; retour dans l'app : au plus toutes les 6 h.
    void programmerDimanche(supabase, userId, true);
    const sub = AppState.addEventListener("change", (etat) => {
      if (etat === "active") void programmerDimanche(supabase, userId);
    });
    return () => sub.remove();
  }, [supabase, userId]);

  const reponse = Notifications.useLastNotificationResponse();
  const traitee = useRef<string | null>(null);
  useEffect(() => {
    if (!userId || !reponse || reponse.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const id = reponse.notification.request.identifier;
    if (traitee.current === id) return;
    traitee.current = id;
    const route = routeDeNotification(reponse.notification.request.content.data);
    if (route) router.push(route);
    void Notifications.clearLastNotificationResponseAsync();
  }, [reponse, userId]);
}
