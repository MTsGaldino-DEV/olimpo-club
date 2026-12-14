// O contrato com qualquer provedor de IA: o adaptador traduz estes tipos para a API dele.
export type DefFerramenta = { nome: string; descricao: string; parametros: Record<string, unknown> }; // JSON Schema de objeto
export type Chamada = { id: string; nome: string; args: unknown };
export type MsgModelo =
  | { papel: "cliente"; texto: string }
  | { papel: "agente"; texto: string; chamadas: Chamada[] }
  | { papel: "ferramenta"; id: string; resultado: string };

export interface Modelo {
  gerar(p: { sistema: string; mensagens: MsgModelo[]; ferramentas: DefFerramenta[] }): Promise<{ texto: string; chamadas: Chamada[] }>;
}

export type Ferramenta = DefFerramenta & { executar(args: unknown): Promise<string> };
