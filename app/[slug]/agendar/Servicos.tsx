import { brl, horaCurta, minutos } from "@/lib/horarios";
import { diaCurto, duracao } from "@/lib/rotulos";
import { alternar, economiaDoCombo, naoCabe, somar } from "@/lib/servicos";
import type { Servico } from "@/lib/tipos";
import { Titulo } from "./Titulo";

export function Servicos({
  servicos,
  selecionados,
  onMudar,
  dia,
  hora,
  barbeiro,
  folga,
  onContinuar,
}: {
  servicos: Servico[];
  selecionados: string[];
  onMudar: (ids: string[]) => void;
  dia: string;
  hora: string;
  barbeiro: string;
  folga: number;
  onContinuar: () => void;
}) {
  const tipos = [...new Set(servicos.filter((s) => !s.itens).map((s) => s.tipo))];
  const { min, preco } = somar(selecionados, servicos);
  const cabe = (s: Servico) => !naoCabe(s.id, selecionados, servicos, folga);
  const aviso = `não cabe às ${horaCurta(minutos(hora))}`;

  const caixa = (s: Servico) => (
    <input
      type="checkbox"
      checked={selecionados.includes(s.id)}
      disabled={!cabe(s)}
      onChange={() => onMudar(alternar(selecionados, s.id, servicos))}
      className="size-5 shrink-0 accent-accent"
    />
  );
  const valor = (s: Servico) =>
    cabe(s) ? (
      <b className={s.itens ? "text-base text-accent" : ""}>{brl(s.preco)}</b>
    ) : (
      <span className="rounded-md border border-white/15 px-1.5 py-0.5 text-[10.5px] font-semibold text-mute">{aviso}</span>
    );

  return (
    <>
      <Titulo>
        Monte o <em className="text-accent not-italic">serviço</em>
      </Titulo>

      {tipos.map((tipo) => (
        <fieldset key={tipo}>
          <legend className="mt-3.5 text-[11px] font-bold tracking-[.06em] text-mute uppercase">{tipo}</legend>
          {servicos
            .filter((s) => s.tipo === tipo && !s.itens)
            .map((s) => (
              <label key={s.id} className="flex items-center gap-3 border-b border-white/10 px-0.5 py-[11px] text-[13.5px] has-disabled:text-white/35">
                {caixa(s)}
                <span>
                  {s.nome}
                  <span className="block text-[11px] text-mute">{duracao(s.min)}</span>
                </span>
                <span className="ml-auto">{valor(s)}</span>
              </label>
            ))}
        </fieldset>
      ))}

      {servicos
        .filter((s) => s.itens)
        .map((s) => (
          <label
            key={s.id}
            className="mt-3 flex items-center gap-3 rounded-2xl border border-accent bg-accent/10 p-3 has-disabled:border-white/10 has-disabled:bg-transparent has-disabled:text-white/35"
          >
            {caixa(s)}
            <span>
              <span className="rounded-[5px] bg-accent px-1.5 py-0.5 text-[9.5px] font-extrabold text-ink uppercase">Combo</span>
              <span className="mt-1 block text-[13.5px] font-bold">{s.nome}</span>
              <span className="block text-[11px] text-mute">{duracao(s.min)}</span>
            </span>
            <span className="ml-auto flex items-center gap-2">
              {cabe(s) && economiaDoCombo(s, servicos) > 0 && (
                <s className="text-[11px] text-mute">
                  <span className="sr-only">avulso </span>
                  {brl(somar(s.itens!, servicos).preco)}
                </s>
              )}
              {valor(s)}
            </span>
          </label>
        ))}

      <div className="sticky bottom-0 -mx-4 mt-auto -mb-6 border-t border-white/10 bg-ink-2/95 px-3.5 pt-3 pb-4 backdrop-blur">
        <div aria-live="polite">
          <p className="flex justify-between gap-2 text-[11px] text-mute">
            <span>
              <span className="inline-block first-letter:uppercase">{diaCurto(dia)}</span> às {hora} · {barbeiro}
            </span>
            <span className="shrink-0">
              {selecionados.length === 0
                ? "Escolha um serviço"
                : `${selecionados.length === 1 ? "1 serviço" : `${selecionados.length} serviços`} · ${duracao(min)}`}
            </span>
          </p>
          <p className="mt-0.5 flex items-baseline justify-between text-sm font-bold">
            <span>Total</span>
            <b className="text-[17px] text-accent">{brl(preco)}</b>
          </p>
        </div>
        <button
          type="button"
          disabled={selecionados.length === 0}
          onClick={onContinuar}
          className="mt-2.5 h-[46px] w-full rounded-2xl bg-accent text-[15px] font-bold text-ink disabled:bg-[#3a3a3f] disabled:text-[#88888c]"
        >
          Continuar
        </button>
      </div>
    </>
  );
}
