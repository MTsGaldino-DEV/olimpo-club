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

// Palavra curta aparece em frase comum ("vou sair às 18h"): só vale quando é a mensagem inteira.
const SO_ISSO = /^(?:sair|pare|parar|stop|pode parar|nao quero mais)$/;
// frase explícita vale em qualquer lugar do texto
const PEDIDO =
  /\b(?:nao quero (?:mais )?receber|nao quero mais (?:(?:essas?|estas?) )?mensage(?:m|ns)|(?:para|pare|parem|parar) de (?:me )?(?:mandar|enviar|receber)|nao me (?:mande|manda|mandem|envie|envia|enviem) mais(?! (?:tarde|cedo)\b)|sair da lista)\b/;

/** Ignora acento, maiúscula, pontuação, "por favor" e "obrigado". */
export function pediuParar(texto: string): boolean {
  const limpo = texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(?:por favor|pfv|obrigad[oa])\b/g, "")
    .replace(/ +/g, " ")
    .trim();
  return SO_ISSO.test(limpo) || PEDIDO.test(limpo);
}

export const FORA_DA_JANELA = "Fora da janela de 24 horas. No WhatsApp oficial, só dá para mandar um modelo aprovado.";

/** Texto livre só até 24 horas (inclusive) depois da última mensagem do cliente. */
export function janelaAberta(ultimaDoCliente: string | null, agora: string): boolean {
  if (!ultimaDoCliente) return false;
  const passados =
    diasEntre(ultimaDoCliente.slice(0, 10), agora.slice(0, 10)) * 1440 + minutos(agora.slice(11)) - minutos(ultimaDoCliente.slice(11));
  return passados <= 1440;
}
