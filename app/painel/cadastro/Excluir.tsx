"use client"; // excluir não tem volta: confirma dentro do diálogo

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { botao, Confirmacao, Dialogo, Recado, useEnvio } from "../agenda/Dialogo";
import { apagarCliente } from "./acoes";

export function ExcluirCliente({ id, nome }: { id: string; nome: string }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" className={`${botao} text-red`} onClick={() => setAberto(true)}>
        Excluir cliente
      </button>
      {aberto && <Confirmar id={id} nome={nome} aoFechar={() => setAberto(false)} />}
    </>
  );
}

function Confirmar({ id, nome, aoFechar }: { id: string; nome: string; aoFechar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const { recado, enviando, enviar } = useEnvio(() => router.replace("/painel/cadastro"));
  return (
    <Dialogo ref={dialogo} titulo="Excluir cliente" aoFechar={aoFechar}>
      <p>
        <b>{nome}</b> sai do cadastro e o histórico vai junto: horários (também os que ainda estão marcados), plano e
        mensagens automáticas. Não dá para desfazer.
      </p>
      <Recado texto={recado} />
      <Confirmacao
        pergunta="Excluir?"
        sim="Sim, excluir"
        enviando={enviando}
        aoVoltar={() => dialogo.current?.close()}
        aoConfirmar={() => enviar(() => apagarCliente(id))}
      />
    </Dialogo>
  );
}
