import { describe, expect, it } from "vitest";

import { availabilityItems, lastAvailabilityDay } from "../availability";

describe("availabilityItems", () => {
  it("trie par jour puis par heure, sans les jours passés", () => {
    const items = availabilityItems(
      [
        { id: "2", day: "2026-12-12", start_time: "18:00:00", end_time: "20:00:00", note: "" },
        { id: "1", day: "2026-12-12", start_time: "13:00:00", end_time: "15:30:00", note: "pas de shift" },
        { id: "0", day: "2026-12-01", start_time: "13:00:00", end_time: "15:00:00", note: "" },
      ],
      "2026-12-08",
    );
    expect(items.map((i) => i.id)).toEqual(["1", "2"]);
    expect(items[0].note).toBe("pas de shift");
    expect(items[0].timeLabel).toMatch(/13/);
  });

  it("dernier jour : dans un an", () => {
    expect(lastAvailabilityDay("2026-12-08")).toBe("2027-12-08");
  });
});
