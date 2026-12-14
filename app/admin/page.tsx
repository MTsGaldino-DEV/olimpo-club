import type { Metadata } from "next";
import { sair } from "@/app/login/acoes";
import { exigirAdmin, listarBarbearias } from "@/lib/servidor/admin";
import { criarAdmin } from "@/lib/supabase/admin";
import { botao } from "../painel/agenda/Dialogo";
import { AcoesBarbearia } from "./AcoesBarbearia";
import { NovaBarbearia } from "./NovaBarbearia";

export const metadata: Metadata = { title: "Barbearias · Olimpo Club" };

const caixa = "rounded-[14px] border border-line bg-card p-3.5";
const titulo = "font-display text-[15px] font-extrabold";
const selo = "rounded-full px-2 py-0.5 text-[10.5px] font-bold";
const data = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" });

export default async function Admin() {
  await exigirAdmin();
  const lojas = await listarBarbearias(criarAdmin());

  return (
    <main className="min-h-dvh bg-bg text-[13px] text-text [--foco:#4f7cf3]">
      <div className="mx-auto grid max-w-[900px] gap-3.5 px-5 py-[18px]">
        <header className="flex items-center gap-2">
          <h1 className="mr-auto font-display text-lg font-extrabold">Barbearias</h1>
          <form action={sair}>
            <button type="submit" className={botao}>
              Sair
            </button>
          </form>
        </header>

        <section className={caixa}>
          <h2 className={`${titulo} mb-2`}>Nova barbearia</h2>
          <NovaBarbearia />
        </section>

        <section className={`${caixa} overflow-x-auto`}>
          <h2 className={`${titulo} mb-2`}>Cadastradas</h2>
          <table className="w-full text-left">
            <thead className="text-[11.5px] text-suave">
              <tr>
                {["Nome", "Endereço", "E-mail do dono", "Criada em", "Situação"].map((c) => (
                  <th key={c} scope="col" className="py-1.5 pr-3 font-semibold">
                    {c}
                  </th>
                ))}
                <th scope="col">
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {lojas.map((b) => (
                <tr key={b.id} className="border-t border-line">
                  <td className="py-2 pr-3 font-bold">
                    {b.nome} {b.demo && <span className={`${selo} bg-[#f0f1f4] text-suave`}>Demonstração</span>}
                  </td>
                  <td className="py-2 pr-3">/{b.slug}</td>
                  <td className="py-2 pr-3 break-all">{b.email}</td>
                  <td className="py-2 pr-3">{data.format(new Date(b.criadoEm))}</td>
                  <td className={`py-2 pr-3 font-semibold ${b.ativa ? "text-[#1b7a52]" : "text-red"}`}>
                    {b.ativa ? "Ativa" : "Suspensa"}
                  </td>
                  <td className="py-2">{!b.demo && <AcoesBarbearia loja={{ id: b.id, nome: b.nome, ativa: b.ativa }} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </main>
  );
}
