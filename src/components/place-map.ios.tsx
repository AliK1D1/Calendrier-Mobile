/**
 * Carte des lieux sur iPhone : Apple Plans (`apple-map.tsx`) dans l'app installée. Dans Expo Go,
 * le module natif expo-maps n'existe pas : pas de carte (comme sur Android), l'écran reste
 * utilisable (recherche d'adresse, liste des lieux).
 */
import { requireOptionalNativeModule } from "expo";
import type { ComponentType } from "react";

import { avecModuleNatif } from "@/features/modules-natifs";

import { PlaceMap as SansCarte } from "./place-map";

type PlaceMapProps = Parameters<typeof SansCarte>[0];

export const PlaceMap: ComponentType<PlaceMapProps> = avecModuleNatif<ComponentType<PlaceMapProps>>(
  requireOptionalNativeModule("ExpoMaps") !== null,
  // Chargé seulement si le module existe : importer expo-maps sans lui lance une erreur.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  () => (require("./apple-map") as typeof import("./apple-map")).PlaceMap,
  SansCarte,
);
