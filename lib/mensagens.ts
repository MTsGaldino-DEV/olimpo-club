import type { TipoAutomacao } from "./tipos.ts";
import { minutos } from "./horarios.ts";
import { diasEntre } from "./relogio.ts";

/** Troca `{campo}` pelo valor; campo sem valor fica como está. */
export const preencher = (modelo: string, campos: Record<string, string>): string =>
  modelo.replace(/\{(\w+)\}/g, (inteiro, nome: string) => (Object.hasOwn(campos, nome) ? campos[nome] : inteiro));

export const CAMPOS: Record<TipoAutomacao, string[]> = {
  lembrete: ["nome", "barbeiro", "data", "hora", "servicos", "link"],
  sumido: ["nome", "barbeiro", "ultimo_servico", "dias_sem_vir", "horario_1", "horario_2", "mimo", "validade", "link"],
  aniversario: ["nome", "barbeiro", "mimo", "validade", "link"],
  plano_vencido: ["nome", "plano", "valor", "vencimento", "como_pagar", "link"],
};

// `\b` do JavaScript não trata letra acentuada como letra: o limite de palavra sai de lookarounds Unicode.
const PARAR = /(?<![\p{L}\p{N}_])(?:parar|pare|sair|stop|n[ãa]o\s+quero\s+mais)(?![\p{L}\p{N}_])/iu;
export const pediuParar = (texto: string): boolean => PARAR.test(texto.normalize("NFC"));

export const FORA_DA_JANELA = "Fora da janela de 24 horas. No WhatsApp oficial, só dá para mandar um modelo aprovado.";

/** Texto livre só até 24 horas (inclusive) depois da última mensagem do cliente. */
export function janelaAberta(ultimaDoCliente: string | null, agora: string): boolean {
  if (!ultimaDoCliente) return false;
  const passados =
    diasEntre(ultimaDoCliente.slice(0, 10), agora.slice(0, 10)) * 1440 + minutos(agora.slice(11)) - minutos(ultimaDoCliente.slice(11));
  return passados <= 1440;
}
