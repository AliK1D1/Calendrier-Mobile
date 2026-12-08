import { describe, expect, it } from "vitest";

import { loginErrorCode, normalizeEmail, validateLogin } from "../auth";

describe("connexion mobile", () => {
  it("normalise le courriel", () => {
    expect(normalizeEmail("  Ali@Exemple.CA ")).toBe("ali@exemple.ca");
  });

  it("refuse un formulaire incomplet avant l'appel réseau", () => {
    expect(validateLogin("pas-un-courriel", "Secret123")).toBe("motdepasse");
    expect(validateLogin("ali@exemple.ca", "")).toBe("motdepasse");
    expect(validateLogin("ali@exemple.ca", "x".repeat(201))).toBe("motdepasse");
    expect(validateLogin("ali@exemple.ca", "Secret123")).toBeNull();
  });

  it("traduit les erreurs de Supabase en codes du site", () => {
    expect(loginErrorCode({ status: 429 })).toBe("limite");
    expect(loginErrorCode({ status: 400, code: "email_not_confirmed" })).toBe("confirmer");
    expect(loginErrorCode({ status: 400, code: "invalid_credentials" })).toBe("motdepasse");
    // Pas de réponse du serveur (hors ligne) : ce n'est pas un mauvais mot de passe.
    expect(loginErrorCode({ status: 0 })).toBe("echec");
    expect(loginErrorCode({})).toBe("echec");
  });
});

describe("mot de passe oublié", () => {
  it("lien vers /connexion/nouveau du site et erreurs connues", async () => {
    const { resetErrorCode, resetPasswordRedirect } = await import("../auth");
    expect(resetPasswordRedirect("https://calendrier-opal.vercel.app/")).toBe(
      "https://calendrier-opal.vercel.app/connexion/nouveau",
    );
    expect(resetErrorCode(null)).toBeNull();
    expect(resetErrorCode({ status: 429 })).toBe("limite");
    expect(resetErrorCode({ status: 500 })).toBe("echec");
  });
});
