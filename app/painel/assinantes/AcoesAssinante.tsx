"use client"; // pagar e cancelar não têm volta: os dois confirmam dentro do diálogo

import { useRef, useState } from "react";
import { addMeses } from "@/lib/relogio";
import { diaCurto } from "@/lib/rotulos";
import type { Assinante } from "@/lib/servidor/painel-assinantes";
import { botao, botaoEscuro, Confirmacao, Dados, Dialogo, Recado, useEnvio } from "../agenda/Dialogo";
import { cancelarAssinatura, marcarPago } from "./acoes";

const ACOES = {
  pagar: { titulo: "Marcar como pago", pergunta: "Recebeu o pagamento?", sim: "Sim, marcar como pago", executar: marcarPago },
  cancelar: { titulo: "Cancelar plano", pergunta: "Cancelar este plano?", sim: "Sim, cancelar", executar: cancelarAssinatura },
};
type Acao = keyof typeof ACOES;

export function AcoesAssinante({ assinante }: { assinante: Assinante }) {
  const [acao, setAcao] = useState<Acao | null>(null);
  return (
    <div className="flex justify-end gap-2">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`Marcar como pago o plano de ${assinante.cliente}`}
        className={assinante.situacao === "vencido" ? botaoEscuro : botao}
        onClick={() => setAcao("pagar")}
      >
        Marcar como pago
      </button>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`Cancelar o plano de ${assinante.cliente}`}
        className={`${botao} text-red`}
        onClick={() => setAcao("cancelar")}
      >
        Cancelar
      </button>
      {acao && <Confirmar acao={acao} assinante={assinante} aoFechar={() => setAcao(null)} />}
    </div>
  );
}

function Confirmar({ acao, assinante: a, aoFechar }: { acao: Acao; assinante: Assinante; aoFechar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const fechar = () => dialogo.current?.close();
  const { recado, enviando, enviar } = useEnvio(fechar);
  const { titulo, pergunta, sim, executar } = ACOES[acao];
  const linhas: [string, string][] = [
    ["Cliente", a.cliente],
    ["Plano", a.plano],
    [a.situacao === "vencido" ? "Venceu" : "Vence", diaCurto(a.venceEm)],
  ];
  if (acao === "pagar") linhas.push(["Passa a vencer", diaCurto(addMeses(a.venceEm, 1))]);

  return (
    <Dialogo ref={dialogo} titulo={titulo} aoFechar={aoFechar}>
      <Dados linhas={linhas} />
      <Recado texto={recado} />
      <Confirmacao
        pergunta={pergunta}
        sim={sim}
        enviando={enviando}
        aoVoltar={fechar}
        aoConfirmar={() => enviar(() => executar(a.id))}
      />
    </Dialogo>
  );
}
