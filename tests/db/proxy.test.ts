import assert from "node:assert/strict";
import * as modulo from "node:module";
import { test } from "node:test";
import { local } from "./ajuda.ts";

type Resolver = (nome: string, contexto: unknown, proximo: (nome: string, contexto: unknown) => unknown) => unknown;
// os tipos do Node instalados (v20) ainda não conhecem registerHooks
(modulo as unknown as { registerHooks: (g: { resolve: Resolver }) => void }).registerHooks({
  resolve: (nome, contexto, proximo) => proximo(nome === "next/server" ? "next/server.js" : nome, contexto),
});

// sempre o Supabase local, nunca o .env
const chaves = local();
process.env.NEXT_PUBLIC_SUPABASE_URL = chaves.url;
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = chaves.publishable;

const { proxy } = await import("../../proxy.ts");

test("proxy: o redirecionamento leva os cookies e os cabeçalhos da sessão", async (t) => {
  t.mock.method(console, "error", () => {}); // o auth-js registra o refresh recusado, que é o esperado
  // sessão vencida com refresh token inventado: o cliente apaga o cookie e manda não guardar em cache
  const sessao = { access_token: "a.b.c", refresh_token: "inventado", expires_at: 1, token_type: "bearer", user: { id: "x" } };
  const cookie = `sb-${new URL(chaves.url).hostname.split(".")[0]}-auth-token=base64-${Buffer.from(JSON.stringify(sessao)).toString("base64url")}`;
  const { NextRequest } = await import("next/server");
  const r = await proxy(new NextRequest("http://teste/painel", { headers: { cookie } }));
  assert.equal(r.headers.get("location"), "http://teste/login");
  assert.match(r.headers.get("set-cookie") ?? "", /auth-token=;/);
  assert.match(r.headers.get("cache-control") ?? "", /no-store/);
});
