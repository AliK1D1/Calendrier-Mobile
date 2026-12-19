import { describe, expect, it } from "vitest";

import { getMessages } from "@/lib/i18n/messages";

import {
  doitRecalculer,
  ecrireDernierCalcul,
  lireDernierCalcul,
  notificationsDimanche,
  prochainsDimanches,
  type ResultatGroupe,
  resumeDimanche,
  semaineApres,
} from "../rappelDimanche";

const fr = getMessages("fr").sunday;
const en = getMessages("en").sunday;
const G1 = "0b6c3a51-8f6e-4a43-9d3f-2a8c1e5b7d90";
const G2 = "1b6c3a51-8f6e-4a43-9d3f-2a8c1e5b7d90";

function groupe(p: Partial<ResultatGroupe>): ResultatGroupe {
  return { groupId: G1, name: "Les boys", memberCount: 3, jours: 0, meilleur: null, ...p };
}

describe("prochainsDimanches", () => {
  it("donne les dimanches à 17 h, heure de Montréal (heure normale : UTC-5)", () => {
    // Mercredi 10 décembre 2026, 15 h 17 UTC.
    const d = prochainsDimanches(new Date("2026-12-10T15:17:00Z"));
    expect(d.map((x) => x.jour)).toEqual(["2026-12-13", "2026-12-20", "2026-12-27", "2027-01-03"]);
    expect(d[0].at.toISOString()).toBe("2026-12-13T22:00:00.000Z");
  });
  it("un dimanche avant 17 h garde ce dimanche ; après, passe au suivant", () => {
    expect(prochainsDimanches(new Date("2026-12-13T21:59:00Z"), 1)[0].jour).toBe("2026-12-13");
    expect(prochainsDimanches(new Date("2026-12-13T22:00:00Z"), 1)[0].jour).toBe("2026-12-20");
  });
  it("suit l'heure avancée (UTC-4 en été) sans supposer 24 h par jour", () => {
    // Samedi 7 mars 2027 ; l'heure avancée commence le dimanche 14 mars.
    const d = prochainsDimanches(new Date("2027-03-06T12:00:00Z"), 2);
    expect(d[0].at.toISOString()).toBe("2027-03-07T22:00:00.000Z");
    expect(d[1].at.toISOString()).toBe("2027-03-14T21:00:00.000Z");
  });
  it("un samedi soir tard à Montréal (déjà dimanche en UTC) vise bien le lendemain", () => {
    // Samedi 12 décembre, 23 h 30 à Montréal = dimanche 04 h 30 UTC.
    expect(prochainsDimanches(new Date("2026-12-13T04:30:00Z"), 1)[0].jour).toBe("2026-12-13");
  });
});

describe("semaineApres", () => {
  it("commence le lundi à minuit, heure de Montréal", () => {
    const s = semaineApres("2026-12-13");
    expect(s.lundi).toBe("2026-12-14");
    expect(s.debut.toISOString()).toBe("2026-12-14T05:00:00.000Z");
  });
});

describe("resumeDimanche", () => {
  it("aucun groupe : pas de rappel", () => {
    expect(resumeDimanche([], fr)).toBeNull();
  });
  it("met de l'avant le groupe avec le plus de jours, avec son meilleur moment", () => {
    const r = resumeDimanche(
      [
        groupe({ jours: 1, meilleur: { dayLabel: "lundi 14 décembre", timeLabel: "12 h – 13 h", placeName: null } }),
        groupe({
          groupId: G2,
          name: "Volley",
          jours: 3,
          meilleur: { dayLabel: "mardi 15 décembre", timeLabel: "16 h – 17 h", placeName: "Café Névé" },
        }),
      ],
      fr,
    );
    expect(r).toEqual({
      title: "Ta semaine avec ta gang",
      body: "Volley : libres ensemble 3 jours cette semaine. Le meilleur moment : mardi 15 décembre, 16 h – 17 h (Café Névé). Et 1 autre groupe avec des moments.",
      groupId: G2,
    });
  });
  it("singulier et sans lieu", () => {
    const r = resumeDimanche([groupe({ jours: 1, meilleur: { dayLabel: "lundi", timeLabel: "12 h – 13 h", placeName: null } })], fr);
    expect(r?.body).toBe("Les boys : libres ensemble 1 jour cette semaine. Le meilleur moment : lundi, 12 h – 13 h.");
  });
  it("des groupes à plusieurs mais aucun moment", () => {
    const r = resumeDimanche([groupe({ memberCount: 1 }), groupe({ groupId: G2, memberCount: 2 })], fr);
    expect(r).toEqual({ title: fr.title, body: fr.none, groupId: G2 });
  });
  it("seul·e dans ses groupes : inviter sa gang", () => {
    const r = resumeDimanche([groupe({ memberCount: 1, name: "Mon groupe" })], fr);
    expect(r?.body).toBe("Tu es seul·e dans Mon groupe. Envoie le lien d'invitation à ta gang pour voir vos moments libres.");
  });
  it("en anglais", () => {
    const r = resumeDimanche([groupe({ jours: 2, meilleur: null }), groupe({ groupId: G2, jours: 1 })], en);
    expect(r?.body).toBe("Les boys: free together 2 days this week. Plus 1 other group with free moments.");
  });
});

describe("notificationsDimanche", () => {
  const dimanches = prochainsDimanches(new Date("2026-12-10T15:17:00Z"), 3);
  it("rien sans résumé", () => {
    expect(notificationsDimanche(dimanches, null, fr)).toEqual([]);
  });
  it("le résumé au premier dimanche, le texte général ensuite", () => {
    const n = notificationsDimanche(dimanches, { title: "T", body: "B", groupId: G1 }, fr);
    expect(n.map((x) => x.id)).toEqual(["dimanche-2026-12-13", "dimanche-2026-12-20", "dimanche-2026-12-27"]);
    expect(n[0]).toMatchObject({ body: "B", data: { url: `/groupe/${G1}`, kind: "dimanche" } });
    expect(n[1]).toMatchObject({ body: fr.generic, data: { url: "/groupes" } });
  });
});

describe("doitRecalculer", () => {
  const now = new Date("2026-12-10T15:00:00Z");
  it("recalcule la première fois, pour une autre semaine, ou après 6 h", () => {
    expect(doitRecalculer(null, "2026-12-13", now)).toBe(true);
    expect(doitRecalculer({ jour: "2026-12-06", at: now.getTime() }, "2026-12-13", now)).toBe(true);
    expect(doitRecalculer({ jour: "2026-12-13", at: now.getTime() - 6 * 3_600_000 }, "2026-12-13", now)).toBe(true);
  });
  it("ne recalcule pas dans les 6 h", () => {
    expect(doitRecalculer({ jour: "2026-12-13", at: now.getTime() - 3_600_000 }, "2026-12-13", now)).toBe(false);
  });
  it("lit et écrit la trace", () => {
    expect(lireDernierCalcul(ecrireDernierCalcul("2026-12-13", now))).toEqual({ jour: "2026-12-13", at: now.getTime() });
    expect(lireDernierCalcul("n'importe quoi")).toBeNull();
    expect(lireDernierCalcul(null)).toBeNull();
  });
});
