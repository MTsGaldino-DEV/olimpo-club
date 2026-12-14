// Roda o CLI do Supabase contra o projeto na nuvem, com as variáveis do ambiente.
// Uso: node --env-file=.env scripts/supabase-remoto.mjs link | db push
// O CLI lê a senha do banco de SUPABASE_DB_PASSWORD.
import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
if (args[0] === "link") {
  const host = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://sem-url").hostname;
  if (!host.endsWith(".supabase.co")) {
    console.error(`NEXT_PUBLIC_SUPABASE_URL não aponta para um projeto na nuvem (${host})`);
    process.exit(1);
  }
  args.push("--project-ref", host.split(".")[0]);
}

// comando numa linha só: no Windows o npx precisa do shell
const r = spawnSync(`npx supabase ${args.join(" ")}`, { stdio: "inherit", shell: true });
process.exit(r.status ?? 1);
