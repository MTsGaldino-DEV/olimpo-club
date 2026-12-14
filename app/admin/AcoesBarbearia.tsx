"use client";

import { useRef, useState } from "react";
import { botao, botaoEscuro, Confirmacao, Dialogo, Recado, useEnvio } from "../painel/agenda/Dialogo";
import { gerarSenha, mudarSituacao } from "./acoes";
import { SenhaProvisoria } from "./SenhaProvisoria";

type Loja = { id: string; nome: string; ativa: boolean };

export function AcoesBarbearia({ loja }: { loja: Loja }) {
  const [aberto, setAberto] = useState<"situacao" | "senha" | null>(null);
  const botoes = [
    ["situacao", loja.ativa ? "Suspender" : "Reativar"],
    ["senha", "Nova senha"],
  ] as const;
  return (
    <div className="flex justify-end gap-2">
      {botoes.map(([qual, texto]) => (
        <button
          key={qual}
          type="button"
          aria-haspopup="dialog"
          aria-label={`${texto}: ${loja.nome}`}
          className={botao}
          onClick={() => setAberto(qual)}
        >
          {texto}
        </button>
      ))}
      {aberto && <Pergunta loja={loja} qual={aberto} aoFechar={() => setAberto(null)} />}
    </div>
  );
}

function Pergunta({ loja, qual, aoFechar }: { loja: Loja; qual: "situacao" | "senha"; aoFechar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const fechar = () => dialogo.current?.close();
  // a ação é a do momento em que a janela abriu: a lista relida troca "Suspender" por "Reativar"
  const [ativar] = useState(!loja.ativa);
  const [senha, setSenha] = useState("");
  const { recado, enviando, enviar } = useEnvio(qual === "situacao" ? fechar : () => {});

  const { titulo, pergunta, sim } =
    qual === "senha"
      ? { titulo: "Nova senha", pergunta: "A senha atual deixa de valer. Gerar outra?", sim: "Gerar" }
      : ativar
        ? { titulo: "Reativar acesso", pergunta: "O dono volta a entrar e a página volta ao ar. Reativar?", sim: "Reativar" }
        : { titulo: "Suspender acesso", pergunta: "O dono perde o painel e a página sai do ar. Suspender?", sim: "Suspender" };

  return (
    <Dialogo ref={dialogo} titulo={`${titulo}: ${loja.nome}`} aoFechar={aoFechar}>
      {senha ? (
        <>
          <SenhaProvisoria senha={senha} />
          <div className="mt-4 flex justify-end">
            <button type="button" className={botaoEscuro} onClick={fechar}>
              Fechar
            </button>
          </div>
        </>
      ) : (
        <>
          <Recado texto={recado} />
          <Confirmacao
            pergunta={pergunta}
            sim={sim}
            enviando={enviando}
            aoVoltar={fechar}
            aoConfirmar={() =>
              enviar(async () => {
                if (qual === "situacao") return mudarSituacao(loja.id, ativar);
                const r = await gerarSenha(loja.id);
                if (r.ok) setSenha(r.senha);
                return r;
              })
            }
          />
        </>
      )}
    </Dialogo>
  );
}
