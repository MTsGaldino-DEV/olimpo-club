import { Smartphone } from "lucide-react";

/** Nomes e horários inventados só para ilustrar: a legenda diz que é um exemplo. */
const DIA = [
  { hora: "09:00", nome: "Rafael", servico: "Corte" },
  { hora: "09:30", nome: "Diego", servico: "Barba" },
  { hora: "10:00", nome: "Bruno", servico: "Corte e barba", novo: true },
  { hora: "10:30" },
  { hora: "11:00", nome: "Caio", servico: "Corte" },
];

const livre = "rounded-lg border border-dashed border-[#c6cad3] px-3 text-suave";

export function ExemploAgenda() {
  return (
    <figure className="rounded-2xl border border-line bg-card p-4 text-sm text-text shadow-[0_24px_48px_-28px_rgba(29,34,48,0.45)] sm:p-5">
      <figcaption className="mb-3 font-display text-base font-extrabold">Exemplo de um dia na agenda</figcaption>
      <ol className="space-y-2">
        {DIA.map((h) => (
          <li key={h.hora} className="grid grid-cols-[3rem_1fr] items-stretch gap-2">
            <span className="pt-2.5 font-display font-bold tabular-nums">{h.hora}</span>
            {!h.nome ? (
              <p className={`${livre} py-4`}>Livre</p>
            ) : h.novo ? (
              <div className="relative">
                {/* o horário livre que o cliente ocupa: só aparece enquanto a marcação não chega */}
                <div aria-hidden className={`${livre} absolute inset-0 flex items-center`}>
                  Livre
                </div>
                <div className="relative rounded-lg border-2 border-brand bg-[#fbefd6] px-3 py-2 motion-safe:animate-chegar">
                  <p className="font-bold">{h.nome}</p>
                  <p>{h.servico}</p>
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold">
                    <Smartphone aria-hidden className="size-3.5" />
                    Marcou pelo link
                  </p>
                </div>
              </div>
            ) : (
              <div className="rounded-lg bg-bg px-3 py-2">
                <p className="font-bold">{h.nome}</p>
                <p className="text-suave">{h.servico}</p>
              </div>
            )}
          </li>
        ))}
      </ol>
    </figure>
  );
}
