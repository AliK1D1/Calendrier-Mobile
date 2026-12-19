import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { sharePlan, stopSharingPlan } from "../actions";
import { planShareMessage } from "../share";

const PLAN = "00000000-0000-4000-8000-0000000000a1";

function fakeClient(reply: { data?: unknown; error?: { message: string; code?: string } | null }) {
  const calls: string[] = [];
  const client = {
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push(`rpc:${name}:${JSON.stringify(args)}`);
      return { data: reply.data ?? null, error: reply.error ?? null };
    },
  } as unknown as SupabaseClient;
  return { client, calls };
}

describe("partager un plan (mêmes fonctions SQL que le site)", () => {
  it("renvoie le lien public /m/<jeton>", async () => {
    const { client, calls } = fakeClient({ data: "0123456789abcdef" });
    expect(await sharePlan(client, PLAN, "https://freecrew.app")).toEqual({
      ok: true,
      url: "https://freecrew.app/m/0123456789abcdef",
    });
    expect(calls).toEqual([`rpc:share_meetup:{"p_plan":"${PLAN}"}`]);
  });

  it("message de la BD (en français) ou migration manquante", async () => {
    const err = await sharePlan(
      fakeClient({ error: { code: "22023", message: "Ce plan est annulé." } }).client,
      PLAN,
      "https://x",
    );
    expect(err).toEqual({ ok: false, error: "Ce plan est annulé." });
    const old = await sharePlan(fakeClient({ error: { code: "PGRST202", message: "x" } }).client, PLAN, "https://x");
    expect(old.ok === false && old.error).toMatch(/migration-0030/);
    expect((await sharePlan(fakeClient({ data: "pas-un-jeton" }).client, PLAN, "https://x")).ok).toBe(false);
    expect((await sharePlan(fakeClient({}).client, "pas-un-id", "https://x")).ok).toBe(false);
  });

  it("arrêter le partage", async () => {
    const { client, calls } = fakeClient({});
    expect(await stopSharingPlan(client, PLAN)).toEqual({ ok: true });
    expect(calls).toEqual([`rpc:stop_sharing_meetup:{"p_plan":"${PLAN}"}`]);
  });

  it("texte à coller, avec le lien à la fin", () => {
    const text = planShareMessage(
      { title: "Souper", dayLabel: "mardi 16 mars", timeLabel: "18 h – 20 h", where: "Chez Léa" },
      "https://x/m/0123456789abcdef",
    );
    expect(text).toBe("On se voit ? Souper · Mardi 16 mars, 18 h – 20 h · Chez Léa. Dis-moi si t'es là : https://x/m/0123456789abcdef");
  });
});
