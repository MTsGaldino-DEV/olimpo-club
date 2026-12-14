// Cria (ou atualiza) a conta do operador, que entra em /admin.
// Uso: node --env-file=.env scripts/criar-admin.ts        (banco local)
//      node --env-file=.env scripts/criar-admin.ts --remoto (projeto na nuvem)
import { createClient } from "@supabase/supabase-js";

function parar(mensagem: string): never {
  console.error(mensagem);
  process.exit(1);
}

const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: chave, ADMIN_EMAIL, ADMIN_SENHA: senha } = process.env;
const email = ADMIN_EMAIL?.trim().toLowerCase();
if (!email || !senha) parar("Acrescente ADMIN_EMAIL e ADMIN_SENHA ao .env");
if (senha.length < 12) parar("ADMIN_SENHA precisa de 12 caracteres ou mais");
if (!url || !chave) parar("Faltam NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SECRET_KEY no ambiente");

// fora da máquina local, só a pedido
const destino = new URL(url).hostname;
console.log(`Banco de destino: ${destino}`);
if (destino !== "127.0.0.1" && destino !== "localhost" && !process.argv.includes("--remoto"))
  parar("O destino não é local. Para gravar mesmo assim, rode com --remoto.");

const db = createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });

const lista = await db.auth.admin.listUsers({ perPage: 1000 });
if (lista.error) parar(`listUsers: ${lista.error.message}`);
const usuario = lista.data.users.find((u) => u.email === email);

// dono de barbearia não vira operador: o painel dele passaria a mandar para /admin
if (usuario) {
  const loja = await db.from("barbearias").select("slug").eq("dono_id", usuario.id).maybeSingle();
  if (loja.error) parar(`barbearias: ${loja.error.message}`);
  if (loja.data) parar(`${email} já é dono de /${loja.data.slug}. Use outro e-mail para o operador.`);
}

const dados = { password: senha, email_confirm: true, app_metadata: { papel: "admin" } };
const conta = usuario ? await db.auth.admin.updateUserById(usuario.id, dados) : await db.auth.admin.createUser({ email, ...dados });
if (conta.error) parar(`${email}: ${conta.error.message}`);
console.log(`Operador ${usuario ? "atualizado" : "criado"}: ${email}`);
