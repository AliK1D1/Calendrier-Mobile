import { describe, expect, it } from "vitest";

import { connectReturnMessage, icsConfirmInput, icsDoneText, parseCalendarsView } from "../calendars";
import { parseIcs } from "@/lib/import/ics";

describe("parseCalendarsView", () => {
  it("lit l'état du site sans lui faire confiance", () => {
    const v = parseCalendarsView({
      google: { configured: true, status: { accountEmail: "a@gmail.com", calendarCount: 2, lastSyncedAt: null, lastSyncError: "" } },
      outlook: { configured: false, status: null },
      subscriptions: [
        { id: "s1", kind: "ics", name: "F1", source: "formula1.com", countsAsBusy: false, lastSyncedAt: "2026-12-08T10:00:00Z", lastSyncError: "" },
        { kind: "ics" },
        "x",
      ],
      maxSubscriptions: 10,
    });
    expect(v.google).toMatchObject({ configured: true, connected: true, accountEmail: "a@gmail.com", detail: "2 agendas choisis" });
    expect(v.outlook).toMatchObject({ configured: false, connected: false });
    expect(v.subscriptions).toHaveLength(1);
    expect(v.subscriptions[0]).toMatchObject({ id: "s1", countsAsBusy: false });
    expect(parseCalendarsView(null).subscriptions).toEqual([]);
    expect(parseCalendarsView({ subscriptions: "absent", google: { status: "absent" } })).toMatchObject({
      subscriptionsAbsent: true,
      google: { absent: true, connected: false },
    });
  });
});

describe("connectReturnMessage", () => {
  it("reconnaît le résultat renvoyé par le site", () => {
    expect(connectReturnMessage("freecrew://calendriers?google=connecte", "google")).toEqual({
      ok: true,
      text: "Google Agenda connecté et synchronisé.",
    });
    expect(connectReturnMessage("exp://h/--/calendriers?outlook=refuse", "outlook")?.ok).toBe(false);
    expect(connectReturnMessage("freecrew://calendriers?google=toString", "google")).toBeNull();
    expect(connectReturnMessage("freecrew://calendriers", "google")).toBeNull();
  });
});

describe("import .ics", () => {
  const ICS = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "BEGIN:VEVENT",
    "UID:1",
    "DTSTART;TZID=America/Toronto:20270111T080000",
    "DTEND;TZID=America/Toronto:20270111T100000",
    "RRULE:FREQ=WEEKLY;COUNT=10",
    "SUMMARY:Chimie",
    "LOCATION:Local B-201",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  it("confirme tous les blocs, avec la maison ou le lieu choisi", () => {
    const parsed = parseIcs(ICS, { today: "2026-12-08" });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const home = icsConfirmInput(parsed.value, {});
    expect(home.blocks).toHaveLength(1);
    expect(home.places).toEqual([{ locationText: "Local B-201", choice: { kind: "home" } }]);
    const placed = icsConfirmInput(parsed.value, { "Local B-201": "p1" });
    expect(placed.places[0].choice).toEqual({ kind: "place", id: "p1" });
    expect(icsDoneText({ imported: 3, replaced: 2, placesCreated: 0 })).toBe(
      "Horaire importé : 3 blocs importés, 2 anciens remplacés.",
    );
  });
});
