"use client"; // o que há para enviar hoje, uma mensagem por linha

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AUTOMACOES_NOMES } from "@/lib/rotulos";
import type { ItemFila } from "@/lib/servidor/painel-clientes";
import { botao, botaoEscuro, Confirmacao, Recado, useEnvio } from "../agenda/Dialogo";
import { enviarAgora, naoChamar, pular } from "../clientes/acoes";
import { peloWhatsapp } from "./peloWhatsapp";

export function Fila({ itens }: { itens: ItemFila[] }) {
  // o recado fica na lista: a linha recusada costuma sumir na releitura
  const acao = useEnvio(() => {});
  const router = useRouter();
  // o contador do menu é do layout, que não relê ao navegar: relê depois que a página preparou o dia
  useEffect(() => router.refresh(), [router]);
  return (
    <div className="mx-auto max-w-[760px] px-5 py-[18px]">
      <h1 className="font-display text-lg font-extrabold">Enviar hoje</h1>
      <p className="mt-1 text-suave">Ao abrir o WhatsApp, a mensagem conta como enviada.</p>
      <div className="sticky top-0 z-10 bg-bg">
        <Recado texto={acao.recado} />
      </div>
      {itens.length === 0 ? (
        <p className="mt-4 rounded-[14px] border border-line bg-card p-6 text-center text-suave">Nada para enviar agora.</p>
      ) : (
        <ul className="mt-3 grid gap-2.5">
          {itens.map((i) => (
            <Linha key={`${i.id}:${i.passo}`} item={i} acao={acao} />
          ))}
        </ul>
      )}
    </div>
  );
}

function Linha({ item: i, acao }: { item: ItemFila; acao: ReturnType<typeof useEnvio> }) {
  const [confirmar, setConfirmar] = useState<"pular" | "parar" | null>(null);
  const ficha = `/painel/clientes/${i.tipo}?c=${i.clienteId}`;
  const aviso = "text-[11.5px] font-semibold text-red";
  return (
    <li className="grid gap-2 rounded-[14px] border border-line bg-card p-3.5">
      <div>
        <h2 className="font-bold">
          <Link href={ficha}>{i.cliente}</Link>
        </h2>
        <p className="text-[11.5px] text-suave">
          {AUTOMACOES_NOMES[i.tipo]} · passo {i.passo} de {i.total} ({i.nomePasso})
        </p>
      </div>
      <p className="whitespace-pre-wrap break-words rounded-[10px] bg-bg px-3 py-2">{i.texto}</p>
      {i.falta && (
        <p className={aviso}>
          Falta preencher {i.falta}.{" "}
          <Link href={ficha} className="underline">
            Editar a mensagem
          </Link>
        </p>
      )}
      {i.semNumero && (
        <p className={aviso}>
          Falta um WhatsApp completo no cadastro.{" "}
          <Link href={`/painel/cadastro/${i.clienteId}`} className="underline">
            Corrigir o número
          </Link>
        </p>
      )}
      {confirmar ? (
        <Confirmacao
          pergunta={confirmar === "pular" ? "Pular esta mensagem?" : `Não chamar mais em "${AUTOMACOES_NOMES[i.tipo]}"?`}
          sim={confirmar === "pular" ? "Sim, pular" : "Sim, não chamar"}
          enviando={acao.enviando}
          aoVoltar={() => setConfirmar(null)}
          aoConfirmar={() => acao.enviar(() => (confirmar === "pular" ? pular(i.id, i.passo) : naoChamar(i.id)))}
        />
      ) : (
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={acao.enviando} className={`${botao} mr-auto`} onClick={() => setConfirmar("parar")}>
            Não chamar mais
          </button>
          <button type="button" disabled={acao.enviando} className={botao} onClick={() => setConfirmar("pular")}>
            Pular
          </button>
          <button
            type="button"
            disabled={acao.enviando || !!i.falta || i.semNumero}
            className={botaoEscuro}
            onClick={() => peloWhatsapp(acao.enviar, () => enviarAgora(i.id, i.passo))}
          >
            Enviar pelo WhatsApp
          </button>
        </div>
      )}
    </li>
  );
}
