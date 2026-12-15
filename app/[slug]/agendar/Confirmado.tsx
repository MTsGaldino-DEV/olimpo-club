import Link from "next/link";
import { brl } from "@/lib/horarios";
import { ics } from "@/lib/ics";
import { CONFERIR_PLANO } from "@/lib/plano";
import { diaCurto } from "@/lib/rotulos";
import type { Marcado } from "./Cadastro";
import { Titulo } from "./Titulo";

export function Confirmado({
  barbearia,
  agendamento,
  barbeiro,
  servicos,
  whatsapp,
  lembretes,
}: {
  barbearia: { slug: string; nome: string; local: string };
  agendamento: Marcado;
  barbeiro: string;
  /** "Corte + Barba" */
  servicos: string;
  whatsapp: string;
  lembretes: boolean;
}) {
  const { id, inicio, min, total, aviso, uso, conferir } = agendamento;
  const doPlano = aviso ?? (uso === "incluso" ? "Incluso no seu plano." : uso && `Plano: ${uso} usados neste ciclo.`);
  const plano = conferir ? CONFERIR_PLANO : doPlano;

  function salvarNaAgenda() {
    const texto = ics({ id, inicio, min, titulo: `${servicos} · ${barbearia.nome}`, local: barbearia.local });
    const url = URL.createObjectURL(new Blob([texto], { type: "text/calendar;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "horario.ics";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const linhas = [
    ["Quando", <span key="q" className="inline-block first-letter:uppercase">{`${diaCurto(inicio.slice(0, 10))} · ${inicio.slice(11)}`}</span>],
    ["Barbeiro", barbeiro],
    ["Serviços", servicos],
    ["A pagar", brl(total)],
  ] as const;

  return (
    <div className="flex flex-1 flex-col justify-center px-2 py-6 text-center">
      <span aria-hidden className="mx-auto grid size-[68px] place-items-center rounded-full border border-ok/50 bg-ok/10 text-3xl text-ok">
        ✓
      </span>
      <Titulo>
        Cadeira <em className="text-accent not-italic">garantida</em>
      </Titulo>
      {lembretes && <p className="mt-1.5 text-[12.5px] text-mute">Você recebe um lembrete no WhatsApp antes do horário.</p>}

      <dl className="mt-5 rounded-[18px] border border-white/10 bg-ink-2 p-3.5 text-left text-[13px]">
        {linhas.map(([nome, valor]) => (
          <div key={nome} className="flex justify-between gap-3 py-[5px]">
            <dt className="text-mute">{nome}</dt>
            <dd className="text-right font-bold">{valor}</dd>
          </div>
        ))}
      </dl>
      {plano && <p className="mt-2.5 rounded-xl border border-white/10 px-3 py-2.5 text-xs">{plano}</p>}

      <button type="button" onClick={salvarNaAgenda} className="mt-5 h-[52px] rounded-2xl bg-accent text-[15px] font-bold text-ink">
        Salvar na agenda do celular
      </button>
      <Link
        href={`/${barbearia.slug}/meus-horarios?w=${whatsapp}`}
        className="mt-2.5 grid h-[52px] place-items-center rounded-2xl border border-white/10 text-[15px] font-semibold"
      >
        Remarcar ou cancelar
      </Link>
    </div>
  );
}
