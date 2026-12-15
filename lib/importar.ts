// Leitura do CSV de clientes. Puro: o banco fica em lib/servidor/painel-cadastro.ts.
import { diaValido } from "./horarios.ts";
import { hojeDemo } from "./relogio.ts";
import { whatsappCompleto } from "./rotulos.ts";

export const MAX_BYTES = 1024 * 1024;
export const MAX_LINHAS = 5000;
export const ARQUIVO_GRANDE = "O arquivo passa de 1 MB. Divida em arquivos menores.";

export type ClienteLido = { nome: string; whatsapp: string; nascimento: string | null };
export type Invalido = { linha: number; motivo: string };

/** UTF-8 e, se os bytes não forem, windows-1252 (o "CSV" do Excel em português). */
export function decodificar(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** Nome com os espaços arrumados, de 2 a 60 caracteres (como no agendamento); null se não der. */
export function lerNome(v: unknown): string | null {
  if (typeof v !== "string" || /[\p{Cc}\p{Cs}]/u.test(v)) return null;
  const nome = v.trim().replace(/\s+/g, " ");
  return nome.length >= 2 && nome.length <= 60 ? nome : null;
}

export const nascimentoValido = (dia: string, hoje: string) => diaValido(dia) && dia >= "1900-01-01" && dia < hoje;

/** "dd/mm/aaaa" ou "aaaa-mm-dd" -> "aaaa-mm-dd"; o que não for nenhum dos dois volta como veio. */
function paraDia(texto: string): string {
  const br = texto.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return br ? `${br[3]}-${br[2].padStart(2, "0")}-${br[1].padStart(2, "0")}` : texto;
}

/** As células de uma linha. Aspas protegem o separador e `""` é uma aspa. */
function celulas(linha: string, separador: string): string[] {
  const saida = [""];
  let aspas = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    const n = saida.length - 1;
    if (aspas) {
      if (c !== '"') saida[n] += c;
      else if (linha[i + 1] === '"') saida[n] += linha[++i];
      else aspas = false;
    } else if (c === separador) saida.push("");
    else if (c === '"' && !saida[n].trim()) aspas = true;
    else saida[n] += c;
  }
  return saida.map((s) => s.trim());
}

const semAcento = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
// em ordem de preferência
const NUMERO = ["whatsapp", "celular", "telefone"];

/** `linha` conta do começo do arquivo; `linhas` é quantas têm dados (sem o cabeçalho e as vazias). */
export function lerClientes(texto: string, hoje = hojeDemo(0)): { validos: ClienteLido[]; invalidos: Invalido[]; linhas: number } {
  const cruas = texto.split(/\r\n|\r|\n/);
  // vale a primeira linha, fora das aspas: nas outras, um endereço cheio de vírgulas enganaria
  const primeira = cruas.map((l) => l.replace(/"[^"]*"/g, "")).find((l) => l.trim());
  const separador = primeira?.includes(";") ? ";" : ",";
  // ponytail: campo entre aspas não quebra linha; assim uma aspa solta estraga só a própria linha
  const lidas = cruas
    .map((l, i) => ({ linha: i + 1, c: celulas(l, separador) }))
    .filter((l) => l.c.some(Boolean));

  let colunas = { nome: 0, whatsapp: 1, nascimento: 2 };
  const titulos = lidas[0]?.c.map(semAcento) ?? [];
  if (titulos.some((t) => t === "nome" || NUMERO.includes(t))) {
    colunas = {
      nome: titulos.indexOf("nome"),
      whatsapp: NUMERO.map((n) => titulos.indexOf(n)).find((i) => i >= 0) ?? -1,
      nascimento: titulos.findIndex((t) => /nasc|anivers/.test(t)),
    };
    const { linha } = lidas.shift()!;
    if (colunas.nome < 0 || colunas.whatsapp < 0) {
      const motivo = "O cabeçalho precisa das colunas nome e whatsapp (ou telefone/celular).";
      return { validos: [], invalidos: [{ linha, motivo }], linhas: lidas.length };
    }
  }

  const validos: ClienteLido[] = [];
  const invalidos: Invalido[] = [];
  const vistos = new Set<string>();
  for (const { linha, c } of lidas) {
    const invalida = (motivo: string) => invalidos.push({ linha, motivo });
    const numero = c[colunas.whatsapp] ?? "";
    // o Excel troca o número longo por 1,19876E+10: os dígitos já se perderam, e o que sobra parece um número
    if (/e\+?\d/i.test(numero)) {
      invalida("Número em notação científica: formate a coluna como texto na planilha e exporte de novo.");
      continue;
    }
    const whatsapp = whatsappCompleto(numero);
    if (!whatsapp) {
      invalida(numero ? "Número de WhatsApp inválido: use DDD e número." : "Sem número de WhatsApp.");
      continue;
    }
    const nome = lerNome(c[colunas.nome] ?? "");
    if (!nome) {
      invalida("O nome vai de 2 a 60 caracteres.");
      continue;
    }
    const nascimento = paraDia(c[colunas.nascimento] ?? "") || null;
    if (nascimento && !nascimentoValido(nascimento, hoje)) {
      invalida("Data de nascimento inválida: use dd/mm/aaaa.");
      continue;
    }
    if (vistos.has(whatsapp)) continue;
    vistos.add(whatsapp);
    validos.push({ nome, whatsapp, nascimento });
  }
  return { validos, invalidos, linhas: lidas.length };
}
