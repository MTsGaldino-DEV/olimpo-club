// Tipos compartilhados da demo. Datas são texto local de Brasília ("YYYY-MM-DD" e "YYYY-MM-DDTHH:mm").

/** Minutos desde 0h. Chave 0 = domingo; null = fechado. */
export type Expediente = Record<number, [abre: number, fecha: number] | null>;
/** `inicio` local "YYYY-MM-DDTHH:mm" */
export type Ocupado = { barbeiroId: string; inicio: string; min: number };
export type Barbeiro = { id: string; nome: string; cor: string };
/** `itens` != null: combo */
export type Servico = { id: string; nome: string; tipo: string; preco: number; min: number; itens: string[] | null };
export type Plano = {
  id: string;
  nome: string;
  preco: number;
  tipo: "cortes" | "livre";
  cortesMes: number | null;
  servicoIds: string[];
};
export type Assinatura = {
  id: string;
  clienteId: string;
  planoId: string;
  inicio: string;
  venceEm: string;
  situacao: "ativa" | "cancelada";
};
export type TipoAutomacao = "lembrete" | "sumido" | "aniversario" | "plano_vencido";
export type Modo = "automatico" | "semi" | "manual";
export type Passo = { nome: string; aposDias: number; modelo: string; mimo: string | null };
export type PassoLembrete = { nome: string; antesHoras: number; modelo: string };
