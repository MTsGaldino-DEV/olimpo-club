import type { Metadata } from "next";
import { sair } from "@/app/login/acoes";

export const metadata: Metadata = { title: "Acesso suspenso · Olimpo Club" };

export default function Suspensa() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-bg px-6 text-center text-text [--foco:#4f7cf3]">
      <h1 className="font-display text-xl font-extrabold">Seu acesso está suspenso. Fale com a gente.</h1>
      <form action={sair}>
        <button type="submit" className="cursor-pointer rounded-[10px] bg-text px-4 py-2 text-sm font-semibold text-white">
          Sair
        </button>
      </form>
    </main>
  );
}
