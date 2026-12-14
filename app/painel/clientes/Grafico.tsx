// Cartões e gráficos de barras em CSS. A barra é só desenho: o valor vai sempre escrito ao lado.

export function Cartao({ titulo, valor, nota }: { titulo: string; valor: string | number; nota?: string }) {
  return (
    <li className="rounded-[14px] border border-line bg-card p-3.5">
      <p className="text-[11.5px] text-suave">{titulo}</p>
      <p className="mt-0.5 text-[26px] font-extrabold tracking-tight">{valor}</p>
      {nota && <p className="text-[11px] font-semibold text-suave">{nota}</p>}
    </li>
  );
}

export function Quadro({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[14px] border border-line bg-card p-3.5">
      <h2 className="mb-2 text-[12.5px] font-bold">{titulo}</h2>
      {children}
    </section>
  );
}

const vazio = <p className="py-4 text-center text-xs text-suave">Nada enviado no período.</p>;

/** Barras deitadas, todas na escala de `maximo`. */
export function Barras({ itens, maximo }: { itens: { nome: string; valor: number; nota?: string }[]; maximo: number }) {
  if (!maximo) return vazio;
  return (
    <ul>
      {itens.map((i) => (
        <li key={i.nome} className="grid grid-cols-[130px_1fr_92px] items-center gap-2.5 py-1.5 text-xs">
          <span>{i.nome}</span>
          <span aria-hidden className="h-3.5 overflow-hidden rounded bg-[#f0f1f4]">
            <span className="block h-full rounded-r bg-blue" style={{ width: `${(100 * i.valor) / maximo}%` }} />
          </span>
          <span className="text-right">
            <b className="text-[13px]">{i.valor}</b>
            {i.nota && <span className="ml-1.5 text-[11px] text-suave">{i.nota}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Colunas em pé. */
export function Colunas({ itens }: { itens: { nome: string; valor: number; texto: string }[] }) {
  const maximo = Math.max(...itens.map((i) => i.valor));
  return (
    <ul className="flex items-end gap-3">
      {itens.map((i) => (
        <li key={i.nome} title={`${i.nome}: ${i.texto}`} className="flex flex-1 flex-col items-center gap-1">
          <span className="text-[11px] font-semibold">{i.texto}</span>
          <span
            aria-hidden
            className="w-full max-w-12 rounded-t bg-blue"
            style={{ height: maximo ? Math.max(2, Math.round((120 * i.valor) / maximo)) : 2 }}
          />
          <span className="text-[11px] text-suave">{i.nome}</span>
        </li>
      ))}
    </ul>
  );
}
