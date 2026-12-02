import { describe, expect, it } from "vitest";

import { avecModuleNatif } from "../modules-natifs";

describe("avecModuleNatif", () => {
  it("charge la version native quand le module est présent", () => {
    expect(avecModuleNatif(true, () => "natif", "repli")).toBe("natif");
  });

  it("garde la solution de repli sans jamais charger le module absent (Expo Go)", () => {
    let charge = false;
    const resultat = avecModuleNatif(
      false,
      () => {
        charge = true;
        throw new Error("Cannot find native module 'ExpoMaps'");
      },
      "repli",
    );
    expect(resultat).toBe("repli");
    expect(charge).toBe(false);
  });
});
