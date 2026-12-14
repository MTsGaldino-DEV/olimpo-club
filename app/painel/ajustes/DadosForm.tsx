"use client";

import { useState } from "react";
import type { BarbeariaDados } from "@/lib/servidor/carregar";
import { botaoEscuro, campo, Recado, rotulo, useEnvio } from "../agenda/Dialogo";
import { salvarDados } from "./acoes";

export function DadosForm({ barbearia: b }: { barbearia: BarbeariaDados }) {
  const link = (nome: string) => b.links.find((l) => l.rotulo === nome)?.url ?? "";
  const [salvo, setSalvo] = useState(false);
  const { recado, enviando, enviar } = useEnvio(() => setSalvo(true));

  return (
    <form
      onChange={() => setSalvo(false)}
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const valor = (nome: string) => String(form.get(nome));
        enviar(() =>
          salvarDados({
            nome: valor("nome"),
            cidade: valor("cidade"),
            endereco: valor("endereco"),
            cor: valor("cor"),
            instagram: valor("instagram"),
            mapa: valor("mapa"),
          }),
        );
      }}
    >
      {/* a chave refaz os campos quando o banco muda (gravação, reiniciar a demonstração) */}
      <div key={JSON.stringify([b.nome, b.cidade, b.endereco, b.cor, b.links])} className="grid grid-cols-2 gap-3">
        <label className={rotulo}>
          Nome
          <input name="nome" required maxLength={60} autoComplete="off" defaultValue={b.nome} className={campo} />
        </label>
        <label className={rotulo}>
          Cidade
          <input name="cidade" maxLength={60} autoComplete="off" defaultValue={b.cidade} className={campo} />
        </label>
        <label className={`${rotulo} col-span-2`}>
          Endereço
          <input name="endereco" maxLength={120} autoComplete="off" defaultValue={b.endereco} className={campo} />
        </label>
        <label className={rotulo}>
          Instagram (link)
          <input name="instagram" type="url" maxLength={300} placeholder="https://" defaultValue={link("Instagram")} className={campo} />
        </label>
        <label className={rotulo}>
          Como chegar (link do mapa)
          <input name="mapa" type="url" maxLength={300} placeholder="https://" defaultValue={link("Como chegar")} className={campo} />
        </label>
        <label className={rotulo}>
          Cor da marca
          <input type="color" name="cor" defaultValue={b.cor} className="mt-1 block h-9 w-20 cursor-pointer" />
        </label>
      </div>
      <Recado texto={recado} />
      <div className="mt-3 flex items-center gap-2.5">
        <button type="submit" disabled={enviando} className={botaoEscuro}>
          {enviando ? "Salvando…" : "Salvar dados"}
        </button>
        <p role="status" className="font-semibold text-[#1b7a52]">
          {salvo ? "Salvo" : ""}
        </p>
      </div>
    </form>
  );
}
