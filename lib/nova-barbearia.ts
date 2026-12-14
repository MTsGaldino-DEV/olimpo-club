// O que uma barbearia real ganha ao ser criada pelo operador. Só no servidor (usa node:crypto).
import { randomInt } from "node:crypto";
import { AUTOMACOES, logo, type DefAutomacao } from "./demo/barbearias.ts";
import type { Expediente } from "./tipos.ts";

/** Endereço da barbearia a partir do nome: "Barbearia São João" vira "barbearia-sao-joao". */
export const slugDe = (nome: string): string =>
  nome
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 40)
    .replace(/^-+|-+$/g, "");

const LIGACOES = new Set(["a", "o", "e", "de", "da", "do", "das", "dos"]);

/** O SVG só recebe letras e números do nome e uma cor `#rrggbb`: nada do que foi digitado vira marcação. */
export function logoDe(nome: string, cor: string): string {
  const palavras = (nome.match(/[\p{L}\p{N}]+/gu) ?? []).filter((p) => !LIGACOES.has(p.toLowerCase()));
  const iniciais = palavras.slice(0, 2).map((p) => [...p][0]).join("").toUpperCase();
  return logo(iniciais, /^#[0-9a-f]{6}$/i.test(cor) ? cor : "#c8902a");
}

// sem 0/O e 1/l/I: a senha costuma ser ditada ou copiada à mão
const ALFABETO = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const senhaProvisoria = (): string => Array.from({ length: 12 }, () => ALFABETO[randomInt(ALFABETO.length)]).join("");

/** Terça a sábado, das 9h às 19h. */
export const EXPEDIENTE_PADRAO: Expediente = {
  0: null,
  1: null,
  2: [540, 1140],
  3: [540, 1140],
  4: [540, 1140],
  5: [540, 1140],
  6: [540, 1140],
};

/** As automações da demonstração, sem envio automático e sem o "como pagar" de exemplo. */
export const automacoesPadrao = (): DefAutomacao[] =>
  AUTOMACOES.map((a) => ({
    ...a,
    modo: a.modo === "automatico" ? "semi" : a.modo,
    config: Object.fromEntries(Object.entries(a.config).filter(([chave]) => chave !== "comoPagar")),
  }));
