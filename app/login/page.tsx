import { Crown } from "lucide-react";
import type { Metadata } from "next";
import { entrar } from "./acoes";

export const metadata: Metadata = { title: "Entrar · Olimpo Club" };

const CONTAS = ["navalha@demo.olimpo.club", "porto@demo.olimpo.club"];
const campo = "mt-1 w-full rounded-lg border border-line px-3 py-2";

export default async function Login({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const { erro } = await searchParams;
  return (
    <main className="flex min-h-screen items-start justify-center bg-bg px-4 pt-16 text-text [--foco:#4f7cf3]">
      <div className="w-full max-w-sm rounded-2xl border border-line bg-card p-8">
        <h1 className="flex items-center justify-center gap-2 font-display text-2xl font-bold">
          <Crown aria-hidden className="text-brand" />
          Olimpo Club
        </h1>
        <form action={entrar} className="mt-6 space-y-4 text-sm font-medium">
          <label className="block">
            E-mail
            <input name="email" type="email" autoComplete="username" required className={campo} />
          </label>
          <label className="block">
            Senha
            <input name="senha" type="password" autoComplete="current-password" required className={campo} />
          </label>
          {erro && (
            <p role="alert" className="text-red">
              E-mail ou senha incorretos
            </p>
          )}
          <button type="submit" className="w-full cursor-pointer rounded-lg bg-brand px-3 py-2 font-semibold">
            Entrar
          </button>
        </form>
        <p className="mt-6 text-xs text-text">Contas da demonstração:</p>
        <ul className="text-xs text-text">
          {CONTAS.map((conta) => (
            <li key={conta}>{conta}</li>
          ))}
        </ul>
      </div>
    </main>
  );
}
