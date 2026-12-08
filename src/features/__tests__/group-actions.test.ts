import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import { leaveGroup, regenerateInviteCode, removeMember, reportMember } from "../actions";

const ME = "00000000-0000-4000-8000-00000000000a";
const OTHER = "00000000-0000-4000-8000-00000000000b";
const GROUP = "00000000-0000-4000-8000-0000000000c1";

/** Faux client : note les appels et renvoie la réponse donnée. */
function fakeClient(reply: { data?: unknown; error?: { message: string; code?: string } | null }) {
  const calls: string[] = [];
  const chain = {
    delete: () => (calls.push("delete"), chain),
    eq: (col: string, v: string) => (calls.push(`eq:${col}=${v}`), chain),
    select: async () => ({ data: reply.data ?? null, error: reply.error ?? null }),
  };
  const client = {
    from: (table: string) => (calls.push(`from:${table}`), chain),
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push(`rpc:${name}:${JSON.stringify(args)}`);
      return { data: reply.data ?? null, error: reply.error ?? null };
    },
  } as unknown as SupabaseClient;
  return { client, calls };
}

describe("gestion du groupe (mêmes requêtes que le site)", () => {
  it("quitter : retire ma ligne de group_members", async () => {
    const { client, calls } = fakeClient({ data: [{ user_id: ME }] });
    expect(await leaveGroup(client, ME, GROUP)).toEqual({ ok: true });
    expect(calls).toEqual(["from:group_members", "delete", `eq:group_id=${GROUP}`, `eq:user_id=${ME}`]);
  });

  it("retirer : refuse de me retirer moi-même ; sans ligne supprimée, pas admin", async () => {
    expect((await removeMember(fakeClient({}).client, ME, GROUP, ME)).ok).toBe(false);
    expect(await removeMember(fakeClient({ data: [] }).client, ME, GROUP, OTHER)).toEqual({
      ok: false,
      error: "Seul un admin du groupe peut retirer un membre.",
    });
  });

  it("nouveau lien : renvoie le nouveau code", async () => {
    const { client, calls } = fakeClient({ data: "a".repeat(32) });
    expect(await regenerateInviteCode(client, GROUP)).toEqual({ ok: true, code: "a".repeat(32) });
    expect(calls[0]).toBe(`rpc:regenerate_invite_code:{"gid":"${GROUP}"}`);
  });

  it("signaler : valide d'abord, puis montre le message de la base", async () => {
    const ok = fakeClient({ data: "id" });
    expect(await reportMember(ok.client, ME, { groupId: GROUP, reportedId: OTHER, reason: "spam" })).toEqual({
      ok: true,
    });
    expect(ok.calls[0]).toContain("rpc:report_user:");
    const self = fakeClient({});
    expect((await reportMember(self.client, ME, { groupId: GROUP, reportedId: ME, reason: "spam" })).ok).toBe(false);
    expect(self.calls).toEqual([]);
    const dup = fakeClient({ error: { code: "22023", message: "Tu as déjà signalé cette personne aujourd'hui." } });
    expect(await reportMember(dup.client, ME, { groupId: GROUP, reportedId: OTHER, reason: "spam" })).toEqual({
      ok: false,
      error: "Tu as déjà signalé cette personne aujourd'hui.",
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const old = fakeClient({ error: { code: "PGRST202", message: "not found" } });
    const r = await reportMember(old.client, ME, { groupId: GROUP, reportedId: OTHER, reason: "spam" });
    expect(r.ok).toBe(false);
  });
});
