import { headers } from "next/headers";
import { brl } from "@/lib/horarios";
import { duracao } from "@/lib/rotulos";
import { economiaDoCombo } from "@/lib/servicos";
import { carregarCatalogo, linkDaBarbearia } from "@/lib/servidor/carregar";
import { barbeariaDoDono } from "@/lib/servidor/painel";
import { carregarBarbeiros } from "@/lib/servidor/painel-ajustes";
import { PlanoBotao } from "../assinantes/PlanoBotao";
import { BarbeiroBotao } from "./BarbeiroBotao";
import { CopiarLink } from "./CopiarLink";
import { DadosForm } from "./DadosForm";
import { ExpedienteForm } from "./ExpedienteForm";
import { SenhaForm } from "./SenhaForm";
import { ArquivarBotao, ServicoBotao } from "./ServicoBotoes";

const caixa = "rounded-[14px] border border-line bg-card p-3.5";
const titulo = "font-display text-[15px] font-extrabold";

export default async function Ajustes() {
  const { db, barbearia, temPlano } = await barbeariaDoDono();
  const [{ servicos }, barbeiros, pedido] = await Promise.all([
    carregarCatalogo(db, barbearia.id),
    carregarBarbeiros(db, barbearia.id),
    headers(),
  ]);
  // na demonstração o link aponta para onde o painel está aberto; na real, para o endereço do site
  const origem = `${pedido.get("x-forwarded-proto") ?? "http"}://${pedido.get("x-forwarded-host") ?? pedido.get("host")}`;
  const link = barbearia.demo ? `${origem}/${barbearia.slug}` : linkDaBarbearia(barbearia.slug);
  const simples = servicos.filter((s) => !s.itens);

  return (
    <div className="max-w-[900px] px-5 py-[18px]">
      <h1 className="mb-3.5 font-display text-lg font-extrabold">Ajustes</h1>
      <div className="grid gap-3.5">
        <section id="link" className={caixa}>
          <h2 className={`${titulo} mb-2`}>Link de agendamento</h2>
          <CopiarLink link={link} />
        </section>

        <section id="dados" className={caixa}>
          <h2 className={`${titulo} mb-2`}>Dados da barbearia</h2>
          <DadosForm barbearia={barbearia} />
        </section>

        <section id="servicos" className={caixa}>
          <div className="flex items-center gap-2">
            <h2 className={`${titulo} mr-auto`}>Serviços e combos</h2>
            <ServicoBotao combo={false} simples={simples} />
            {simples.length >= 2 && <ServicoBotao combo simples={simples} />}
          </div>
          <ul className="mt-2">
            {servicos.map((s) => {
              const economia = s.itens ? economiaDoCombo(s, simples) : 0;
              return (
                <li key={s.id} className="flex items-center gap-3 border-t border-line py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{s.nome}</p>
                    <p className="text-[11.5px] text-suave">
                      {s.itens
                        ? `Combo: ${simples.filter((i) => s.itens!.includes(i.id)).map((i) => i.nome).join(" + ")}`
                        : s.tipo}{" "}
                      · {duracao(s.min)}
                    </p>
                  </div>
                  {s.itens && (
                    <p className={`text-[11.5px] font-semibold ${economia > 0 ? "text-[#1b7a52]" : "text-suave"}`}>
                      {economia > 0 ? `economia de ${brl(economia)}` : "sem economia"}
                    </p>
                  )}
                  <b className="w-20 text-right">{brl(s.preco)}</b>
                  <ServicoBotao servico={s} combo={!!s.itens} simples={simples} />
                  <ArquivarBotao servico={s} />
                </li>
              );
            })}
          </ul>
        </section>

        <section id="barbeiros" className={caixa}>
          <div className="flex items-center gap-2">
            <h2 className={`${titulo} mr-auto`}>Barbeiros</h2>
            <BarbeiroBotao />
          </div>
          <ul className="mt-2">
            {barbeiros.map((b) => (
              <li key={b.id} className="flex items-center gap-2.5 border-t border-line py-2">
                <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: b.cor }} />
                <p className="min-w-0 flex-1 truncate font-bold">{b.nome}</p>
                {!b.ativo && <span className="rounded-full bg-[#f0f1f4] px-2 py-0.5 text-[10.5px] font-bold text-suave">Desativado</span>}
                <BarbeiroBotao barbeiro={b} />
              </li>
            ))}
          </ul>
        </section>

        <section id="expediente" className={caixa}>
          <h2 className={`${titulo} mb-2`}>Expediente</h2>
          <ExpedienteForm expediente={barbearia.expediente} />
        </section>

        {!temPlano && (
          <section className={caixa}>
            <h2 className={titulo}>Planos mensais</h2>
            <p className="mt-1 mb-2 text-suave">Ao criar o primeiro plano, Assinantes aparece no menu.</p>
            <div className="grid justify-start">
              <PlanoBotao servicos={simples} texto="Criar plano" />
            </div>
          </section>
        )}

        {!barbearia.demo && (
          <section className={caixa}>
            <h2 className={`${titulo} mb-2`}>Trocar senha</h2>
            <SenhaForm />
          </section>
        )}
      </div>
    </div>
  );
}
