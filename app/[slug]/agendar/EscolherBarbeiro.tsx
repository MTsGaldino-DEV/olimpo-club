import { proximoLivre } from "@/lib/horarios";
import { iniciais, quando } from "@/lib/rotulos";
import type { Barbeiro, Expediente, Ocupado } from "@/lib/tipos";
import { Titulo } from "./Titulo";

export function EscolherBarbeiro({
  barbeiros,
  expediente,
  ocupacao,
  agora,
  escolhido,
  onEscolher,
}: {
  barbeiros: Barbeiro[];
  expediente: Expediente;
  ocupacao: Ocupado[];
  agora: string;
  escolhido?: string;
  onEscolher: (id: string) => void;
}) {
  const proximos = barbeiros.map((b) => proximoLivre(expediente, ocupacao, b.id, agora, 60));
  const primeiro = proximos
    .filter((p) => p !== null)
    .sort((a, b) => `${a.dia}T${a.hora}`.localeCompare(`${b.dia}T${b.hora}`))[0];
  const cartoes = [
    { id: "qualquer", nome: "Qualquer um", detalhe: "O primeiro livre", sinal: "✦", cor: "var(--accent)", proximo: primeiro },
    ...barbeiros.map((b, i) => ({ id: b.id, nome: b.nome, detalhe: "", sinal: iniciais(b.nome), cor: b.cor, proximo: proximos[i] })),
  ];

  return (
    <>
      <Titulo>
        Com quem você <em className="text-accent not-italic">vai cortar?</em>
      </Titulo>
      <ul className="mt-[18px] grid gap-2.5">
        {cartoes.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              disabled={!c.proximo}
              aria-pressed={escolhido === undefined ? undefined : escolhido === c.id}
              onClick={() => onEscolher(c.id)}
              className="flex w-full items-center gap-3 rounded-[18px] border border-white/10 bg-ink-2 p-3 text-left aria-pressed:border-accent disabled:opacity-40"
            >
              <span
                aria-hidden
                className="grid size-[50px] shrink-0 place-items-center rounded-[14px] font-bold"
                style={{ color: c.cor, background: `color-mix(in srgb, ${c.cor} 18%, transparent)` }}
              >
                {c.sinal}
              </span>
              <span className="text-sm font-bold">
                {c.nome}
                {c.detalhe && <span className="block text-[11.5px] font-normal text-mute">{c.detalhe}</span>}
              </span>
              <span className="ml-auto text-right text-[11px] text-accent">
                {c.proximo ? quando(c.proximo.dia, c.proximo.hora, agora.slice(0, 10)) : "sem horário"}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
