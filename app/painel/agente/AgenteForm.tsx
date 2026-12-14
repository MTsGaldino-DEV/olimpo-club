"use client";

import { useState } from "react";
import type { ConfigAgente } from "@/lib/agente/instrucoes";
import { botaoEscuro, campo, Recado, rotulo, useEnvio } from "../agenda/Dialogo";
import { salvarAgente } from "./acoes";

const RESPOSTAS = [
  ["precos", "Preços"],
  ["endereco", "Endereço"],
  ["pagamento", "Pagamento"],
] as const;
const TEXTOS = [
  ["jeito", "Jeito de falar", 200],
  ["mimoMaximo", "Mimo máximo", 100],
] as const;
const PONTAS = [
  ["de", "Das"],
  ["ate", "Até"],
] as const;

export function AgenteForm({ config }: { config: ConfigAgente }) {
  const versao = JSON.stringify(config);
  const [salvo, setSalvo] = useState(""); // a configuração gravada por este formulário
  const { recado, enviando, enviar } = useEnvio(() => {});

  return (
    <form
      onChange={() => setSalvo("")}
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const valor = (nome: string) => String(form.get(nome) ?? "").trim();
        // mesma ordem de chaves de `lerConfig`, para o "Salvo" comparar
        const cfg: ConfigAgente = {
          jeito: valor("jeito"),
          mimoMaximo: valor("mimoMaximo"),
          podeResponder: { precos: form.has("precos"), endereco: form.has("endereco"), pagamento: form.has("pagamento") },
          horario: { de: valor("de"), ate: valor("ate") },
        };
        enviar(async () => {
          const r = await salvarAgente(cfg);
          if (r.ok) setSalvo(JSON.stringify(cfg));
          return r;
        });
      }}
    >
      {/* a chave refaz só os campos quando o que está no banco muda; o "Salvo" fica */}
      <div key={versao} className="grid gap-3">
        {TEXTOS.map(([nome, texto, max]) => (
          <label key={nome} className={rotulo}>
            {texto}
            <input name={nome} required maxLength={max} defaultValue={config[nome]} className={campo} />
          </label>
        ))}
        <fieldset>
          <legend className={rotulo}>O que pode responder</legend>
          <div className="mt-1.5 flex gap-4">
            {RESPOSTAS.map(([nome, texto]) => (
              <label key={nome} className="flex cursor-pointer items-center gap-1.5 font-semibold">
                <input type="checkbox" name={nome} defaultChecked={config.podeResponder[nome]} className="size-4 cursor-pointer accent-text" />
                {texto}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className={rotulo}>Horário em que atende</legend>
          <div className="mt-1 flex gap-3">
            {PONTAS.map(([nome, texto]) => (
              <label key={nome} className="flex items-center gap-1.5 font-semibold">
                {texto}
                <input type="time" name={nome} required defaultValue={config.horario[nome]} className={`${campo} mt-0! w-auto!`} />
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <Recado texto={recado} />
      <div className="mt-3 flex items-center gap-2.5">
        <button type="submit" disabled={enviando} className={botaoEscuro}>
          {enviando ? "Salvando…" : "Salvar configurações"}
        </button>
        <p role="status" className="font-semibold text-[#1b7a52]">
          {salvo === versao ? "Salvo" : ""}
        </p>
      </div>
    </form>
  );
}
