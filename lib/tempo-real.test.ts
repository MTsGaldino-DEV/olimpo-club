import { test } from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import { assinarMudancas } from "./tempo-real.ts";

test("sem token não assina e avisa o erro, sem rejeição solta", async () => {
  let assinou = false;
  const db = {
    channel: () => ({ on: () => {}, subscribe: () => (assinou = true) }),
    realtime: { setAuth: () => Promise.reject(new Error("sem rede")) },
    removeChannel: () => {},
  } as unknown as SupabaseClient;
  const avisos: string[] = [];
  assinarMudancas(db, "loja", ["agendamentos"], () => {}, (status, erro) => avisos.push(`${status}: ${erro?.message}`));
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(avisos, ["CHANNEL_ERROR: sem rede"]);
  assert.equal(assinou, false);
});
