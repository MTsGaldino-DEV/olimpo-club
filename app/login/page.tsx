import type { Metadata } from "next";
import { linkVendas } from "@/lib/vendas";
import { ExemploAgenda } from "../ExemploAgenda";
import { Marca } from "../Marca";
import { sair } from "./acoes";
import { Formulario } from "./Formulario";

export const metadata: Metadata = { title: "Entrar · Olimpo Club" };

const link = "font-semibold underline underline-offset-4";

export default async function Login({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const { erro } = await searchParams;
  const numero = process.env.WHATSAPP_VENDAS;
  const esqueci = linkVendas(numero, "Oi! Esqueci a senha da minha conta no Olimpo Club.");
  const semLoja = linkVendas(numero, "Oi! Minha conta no Olimpo Club ainda não tem barbearia.");

  return (
    <main className="grid min-h-dvh bg-card text-text [--foco:#4f7cf3] lg:grid-cols-2">
      <aside className="hidden flex-col gap-10 bg-brand p-10 [--foco:var(--color-text)] lg:flex xl:p-14">
        <Marca />
        <div className="my-auto w-full max-w-md">
          <p className="mb-8 font-display text-4xl font-extrabold tracking-tight text-balance">
            Veja quem senta na cadeira hoje.
          </p>
          <ExemploAgenda />
        </div>
      </aside>

      <div className="flex flex-col px-5 py-6 lg:justify-center">
        <div className="lg:hidden">
          <Marca />
        </div>
        <div className="mx-auto mt-12 w-full max-w-sm lg:mt-0">
          <h1 className="mb-6 font-display text-3xl font-extrabold tracking-tight">Entrar no painel</h1>

          {erro === "1" && (
            <p role="alert" className="mb-4 font-semibold text-red">
              E-mail ou senha incorretos
            </p>
          )}
          {erro === "sem-barbearia" && (
            <div className="mb-6 rounded-xl border border-line bg-bg p-4">
              <p role="alert" className="font-semibold">
                Sua conta ainda não tem barbearia. Fale com a gente.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-4 text-sm">
                <form action={sair}>
                  <button type="submit" className="cursor-pointer rounded-xl border border-line bg-card px-4 py-2 font-semibold">
                    Sair
                  </button>
                </form>
                {semLoja && (
                  <a href={semLoja} className={link}>
                    Falar com a gente
                  </a>
                )}
              </div>
            </div>
          )}

          <Formulario />

          {esqueci && (
            <p className="mt-5 text-center text-sm">
              <a href={esqueci} className={link}>
                Esqueci a senha
              </a>
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
