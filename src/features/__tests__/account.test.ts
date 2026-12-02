import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import { DELETE_ACCOUNT_TEXT, deleteMyAccount } from "../account";

/** Faux client : note les appels RPC et les déconnexions. */
function fakeClient(error: { message: string; code?: string } | null = null) {
  const calls: string[] = [];
  const client = {
    rpc: async (name: string) => {
      calls.push(`rpc:${name}`);
      return { error };
    },
    auth: {
      signOut: async (opts: { scope: string }) => {
        calls.push(`signOut:${opts.scope}`);
        return { error: null };
      },
    },
  } as unknown as SupabaseClient;
  return { client, calls };
}

describe("deleteMyAccount", () => {
  it("appelle delete_my_account puis retire la session de ce téléphone", async () => {
    const { client, calls } = fakeClient();
    expect(await deleteMyAccount(client)).toEqual({ ok: true });
    expect(calls).toEqual(["rpc:delete_my_account", "signOut:local"]);
  });

  it("erreur : message en français, la session reste", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client, calls } = fakeClient({ message: "boom", code: "XX000" });
    expect(await deleteMyAccount(client)).toEqual({ ok: false, error: DELETE_ACCOUNT_TEXT.failed });
    expect(calls).toEqual(["rpc:delete_my_account"]);
  });

  it("base pas à jour (migration 0026 absente) : le dit", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client } = fakeClient({ message: "not found", code: "PGRST202" });
    const r = await deleteMyAccount(client);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/pas à jour/);
  });
});
