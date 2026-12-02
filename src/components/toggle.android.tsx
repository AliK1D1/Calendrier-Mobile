/**
 * Interrupteur Android : le Switch de Material 3 (@expo/ui) dans l'app installée ; sinon
 * (Expo Go sans ce module natif) l'interrupteur de React Native, pour ne pas planter.
 */
import { requireOptionalNativeModule } from "expo";
import type { ComponentType } from "react";

import { avecModuleNatif } from "@/features/modules-natifs";

import { Toggle as BasicToggle } from "./basic-toggle";

type ToggleProps = { value: boolean; onValueChange: (value: boolean) => void; accessibilityLabel: string };

export const Toggle: ComponentType<ToggleProps> = avecModuleNatif<ComponentType<ToggleProps>>(
  requireOptionalNativeModule("ExpoUI") !== null,
  // Chargé seulement si le module existe : l'importer sans lui lance une erreur.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  () => (require("./material-toggle") as typeof import("./material-toggle")).Toggle,
  BasicToggle,
);
