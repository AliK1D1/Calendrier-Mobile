import { describe, expect, it } from "vitest";

import { parseLeaveByMap } from "../leaveBy";

describe("parseLeaveByMap", () => {
  it("garde les heures de départ valides", () => {
    const map = parseLeaveByMap({
      leaveBy: {
        p1: { mode: "transit", main: "Pars de « Cégep » à 15 h 42", detail: "Arrivée prévue 16 h 05", transit: null, warning: "", urgent: null, note: null, leaveAt: "2026-12-08T20:42:00Z", lateMinutes: 0 },
        p2: { mode: "avion", main: "x" },
        p3: { mode: "walk" },
        p4: "x",
      },
    });
    expect([...map.keys()]).toEqual(["p1"]);
    expect(map.get("p1")).toMatchObject({ mode: "transit", detail: "Arrivée prévue 16 h 05", warning: null, lateMinutes: 0 });
  });

  it("réponse invalide : rien", () => {
    expect(parseLeaveByMap({ error: "Connexion requise." }).size).toBe(0);
    expect(parseLeaveByMap(null).size).toBe(0);
  });
});
