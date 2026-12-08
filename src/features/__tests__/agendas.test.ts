import { describe, expect, it } from "vitest";

import { connectorTitles, initialAgendaChoice, parseAgendaList, toggleAgenda } from "../agendas";

describe("parseAgendaList", () => {
  it("garde les agendas valides et les choix connus", () => {
    const list = parseAgendaList({
      ok: true,
      calendars: [{ id: "a", name: "Perso", main: true }, { id: "b", name: "" }, { name: "sans id" }, "x"],
      current: ["b", "inconnu", 3],
    });
    expect(list.calendars).toEqual([
      { id: "a", name: "Perso", main: true },
      { id: "b", name: "b", main: false },
    ]);
    expect(list.current).toEqual(["b"]);
  });

  it("réponse invalide : liste vide", () => {
    expect(parseAgendaList(null)).toEqual({ calendars: [], current: [] });
  });
});

describe("initialAgendaChoice", () => {
  it("les agendas lus, sinon le principal", () => {
    const calendars = [
      { id: "a", name: "A", main: false },
      { id: "b", name: "B", main: true },
    ];
    expect(initialAgendaChoice({ calendars, current: ["a"] })).toEqual(["a"]);
    expect(initialAgendaChoice({ calendars, current: [] })).toEqual(["b"]);
  });
});

describe("toggleAgenda", () => {
  it("Google : plusieurs, 20 au plus", () => {
    expect(toggleAgenda("google", ["a"], "b")).toEqual(["a", "b"]);
    expect(toggleAgenda("google", ["a", "b"], "a")).toEqual(["b"]);
    const full = Array.from({ length: 20 }, (_, i) => `c${i}`);
    expect(toggleAgenda("google", full, "x")).toHaveLength(20);
  });
  it("Outlook : un seul", () => {
    expect(toggleAgenda("outlook", ["a"], "b")).toEqual(["b"]);
  });
});

describe("connectorTitles", () => {
  it("regroupe les blocs Google et Outlook à venir par titre", () => {
    const rows = [
      { source: "google", title: "Chimie", valid_from: "2026-12-10", place_id: null },
      { source: "google", title: "Chimie", valid_from: "2026-12-17", place_id: null },
      { source: "outlook", title: "Shift", valid_from: "2026-12-01", place_id: null },
      { source: "manual", title: "Gym", valid_from: "2026-12-10", place_id: null },
      { source: null, title: "Rien", valid_from: null, place_id: null },
    ];
    expect(connectorTitles(rows, "2026-12-08")).toEqual([
      { source: "google", title: "Chimie", count: 2, nextDay: "2026-12-10", placeId: null },
    ]);
  });
});
