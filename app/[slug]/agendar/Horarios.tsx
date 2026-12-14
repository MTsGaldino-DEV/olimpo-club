import { horariosLivres, livresQualquerUm, PASSO } from "@/lib/horarios";
import type { Expediente, Ocupado } from "@/lib/tipos";
import { Titulo } from "./Titulo";

export function Horarios({
  expediente,
  ocupacao,
  barbeiroIds,
  agora,
  dia,
  escolhida,
  min = PASSO,
  onEscolher,
  onOutroDia,
}: {
  expediente: Expediente;
  ocupacao: Ocupado[];
  barbeiroIds: string[];
  agora: string;
  dia: string;
  escolhida: string;
  /** Duração que precisa caber; sem serviço escolhido ainda, um passo da grade. */
  min?: number;
  onEscolher: (hora: string) => void;
  onOutroDia: () => void;
}) {
  // a grade inteira do dia (sem ocupação nem "agora"); o que não está em `livres` aparece riscado
  const grade = horariosLivres(expediente, [], barbeiroIds[0], dia, PASSO, "");
  const livres = new Set(livresQualquerUm(expediente, ocupacao, barbeiroIds, dia, min, agora).map((h) => h.hora));
  const periodos = [
    { nome: "Manhã", horas: grade.filter((h) => h < "12:00") },
    { nome: "Tarde", horas: grade.filter((h) => h >= "12:00") },
  ].filter((p) => p.horas.length > 0);
  const semana = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" }).format(new Date(`${dia}T12:00:00Z`));

  return (
    <>
      <div className="mt-3.5 flex items-center gap-3">
        <span aria-hidden className="grid size-[52px] place-items-center rounded-2xl bg-accent font-display text-2xl font-extrabold text-ink">
          {Number(dia.slice(8))}
        </span>
        <div>
          <Titulo className="text-base font-bold">
            <span className="inline-block first-letter:uppercase">{semana}</span>
          </Titulo>
          <p className="text-xs text-mute">
            {livres.size === 1 ? "1 horário livre" : `${livres.size} horários livres`}
          </p>
        </div>
      </div>

      {periodos.map((p) => (
        <section key={p.nome}>
          <h2 className="mt-4 mb-2 flex items-center gap-2 text-[11px] font-bold tracking-[.06em] text-accent uppercase after:h-px after:flex-1 after:bg-white/10">
            {p.nome}
          </h2>
          <div className="grid grid-cols-3 gap-2">
            {p.horas.map((h) => (
              <button
                key={h}
                type="button"
                disabled={!livres.has(h)}
                aria-pressed={livres.has(h) ? h === escolhida : undefined}
                onClick={() => onEscolher(h)}
                className="h-11 rounded-xl border border-white/10 bg-ink-2 text-[15px] font-bold aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-ink disabled:font-medium disabled:text-white/25 disabled:line-through"
              >
                {h}
              </button>
            ))}
          </div>
        </section>
      ))}

      <button type="button" onClick={onOutroDia} className="mt-5 h-11 rounded-2xl border border-white/10 text-sm font-semibold">
        Outro dia
      </button>
    </>
  );
}
