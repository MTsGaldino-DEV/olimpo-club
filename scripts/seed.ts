// Cria os donos e as barbearias da demonstração e grava os dados de exemplo.
// Uso: node --env-file=.env scripts/seed.ts        (banco local)
//      node --env-file=.env scripts/seed.ts --remoto (projeto na nuvem)
import { createClient } from "@supabase/supabase-js";
import { DEMO } from "../lib/demo/barbearias.ts";
import { resetarBarbearia } from "../lib/servidor/demo.ts";

function parar(mensagem: string): never {
  console.error(mensagem);
  process.exit(1);
}

const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: chave, DEMO_SENHA: senha } = process.env;
if (!senha) parar("Acrescente DEMO_SENHA ao .env");
if (!url || !chave) parar("Faltam NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SECRET_KEY no ambiente");

// o seed apaga e regrava: fora da máquina local, só a pedido
const destino = new URL(url).hostname;
console.log(`Banco de destino: ${destino}`);
if (destino !== "127.0.0.1" && destino !== "localhost" && !process.argv.includes("--remoto"))
  parar("O destino não é local. Para gravar mesmo assim, rode com --remoto.");

const db = createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });

function ok<T>(r: { data: T; error: { message: string } | null }, onde: string): T {
  if (r.error) parar(`${onde}: ${r.error.message}`);
  return r.data;
}

const lista = await db.auth.admin.listUsers({ perPage: 1000 });
if (lista.error) parar(`listUsers: ${lista.error.message}`);

for (const def of DEMO) {
  const { slug, nome } = def.barbearia;
  const email = `${slug}@demo.olimpo.club`;
  const usuario = lista.data.users.find((u) => u.email === email);
  const dados = { password: senha, email_confirm: true };
  const conta = usuario
    ? await db.auth.admin.updateUserById(usuario.id, dados)
    : await db.auth.admin.createUser({ email, ...dados });
  if (conta.error) parar(`${email}: ${conta.error.message}`);
  const donoId = conta.data.user.id;

  const existente = ok(await db.from("barbearias").select("id").eq("slug", slug).maybeSingle(), "barbearias");
  const { id } = existente ?? ok(await db.from("barbearias").insert(def.barbearia).select("id").single(), "barbearias")!;
  ok(await db.from("barbearias").update({ dono_id: donoId }).eq("id", id), "barbearias");
  await resetarBarbearia(db, id);
  console.log(`${nome}: ${existente ? "reiniciada" : "criada"} (${email})`);
}
