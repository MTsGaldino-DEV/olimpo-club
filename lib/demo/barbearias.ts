// As duas barbearias fictícias da demonstração e os modelos das automações.
import type { Expediente, Modo, Passo, PassoLembrete, TipoAutomacao } from "../tipos.ts";

export type DefBarbearia = {
  /** Colunas de `barbearias`: o seed cria com elas e o reinício volta a elas. */
  barbearia: {
    slug: string;
    nome: string;
    cidade: string;
    endereco: string;
    cor: string;
    logo_svg: string;
    nota: number;
    avaliacoes: number;
    expediente: Expediente;
    links: { rotulo: string; url: string }[];
    retorno_dias: number;
    demo: true;
  };
  barbeiros: { nome: string; cor: string }[];
  /** Brinde das automações: um serviço que a barbearia vende. */
  mimo: string;
  /** `itens`: chaves dos serviços do combo. */
  servicos: { chave: string; nome: string; tipo: string; preco: number; min: number; itens?: string[] }[];
  planos: { nome: string; preco: number; tipo: "cortes" | "livre"; cortes_mes: number | null; servicos: string[] }[];
  clientes: string[];
  /** Primeiro número dos clientes, depois de "3390000". */
  numeroInicial: number;
};

/** Endereço fictício dos links de agendamento nas mensagens. */
export const ORIGEM = "demo.olimpo.club";

export const logo = (iniciais: string, cor: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="${cor}"/><text x="32" y="33" font-family="'Bricolage Grotesque',sans-serif" font-size="24" font-weight="800" text-anchor="middle" dominant-baseline="central" fill="#0d0d0f">${iniciais}</text></svg>`;

const semana = (dias: number[], abre: number, fecha: number): Expediente =>
  Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, dias.includes(d) ? [abre, fecha] : null]));

const links = (slug: string) => [
  { rotulo: "Instagram", url: `https://example.com/instagram/${slug}` },
  { rotulo: "Como chegar", url: `https://example.com/mapa/${slug}` },
];

/**
 * `quantos` nomes fictícios, cruzando prenomes e sobrenomes dos 40 nomes base (sem repetir até 160).
 * Ao mexer na base, conferir a lista gerada: o cruzamento não pode formar nome de gente conhecida.
 */
const nomes = (base: string, quantos: number) => {
  const pares = base.split(",").map((n) => n.split(" "));
  return Array.from({ length: quantos }, (_, i) => `${pares[i % 40][0]} ${pares[(i + 7 * Math.floor(i / 40)) % 40][1]}`);
};

export const DEMO: DefBarbearia[] = [
  {
    barbearia: {
      slug: "navalha",
      nome: "Barbearia Navalha",
      cidade: "Centro · Gov. Valadares",
      endereco: "Rua das Tesouras, 120 · Centro",
      cor: "#e3b04b",
      logo_svg: logo("BN", "#e3b04b"),
      nota: 5.0,
      avaliacoes: 103,
      expediente: semana([2, 3, 4, 5, 6], 540, 1140),
      links: links("navalha"),
      retorno_dias: 7,
      demo: true,
    },
    mimo: "pezinho grátis",
    barbeiros: [
      { nome: "Erivelton", cor: "#f3a44b" },
      { nome: "João", cor: "#5b7ff0" },
      { nome: "Roberty", cor: "#2fb57d" },
    ],
    servicos: [
      { chave: "corte", nome: "Corte", tipo: "Cabelo", preco: 50, min: 30 },
      { chave: "pezinho", nome: "Pezinho", tipo: "Cabelo", preco: 20, min: 15 },
      { chave: "barba", nome: "Barba", tipo: "Barba e rosto", preco: 45, min: 30 },
      { chave: "barbo", nome: "Barboterapia", tipo: "Barba e rosto", preco: 60, min: 45 },
      { chave: "combo", nome: "Corte + Barba", tipo: "Combo", preco: 90, min: 60, itens: ["corte", "barba"] },
    ],
    planos: [
      { nome: "Mensal 4 cortes", preco: 120, tipo: "cortes", cortes_mes: 4, servicos: ["corte"] },
      { nome: "Clube à vontade", preco: 180, tipo: "livre", cortes_mes: null, servicos: ["corte", "barba"] },
    ],
    clientes: nomes(
      "Adriano Pacheco,Breno Quintela,Caio Sarmento,Danilo Furtado,Elias Brandão,Fábio Seixas,Gilson Arruda,Heitor Valença," +
      "Igor Macedo,Jonas Peixoto,Kauê Bittencourt,Leandro Sampaio,Márcio Toledo,Nícolas Barreto,Otávio Lacerda,Paulo Sena," +
      "Renan Coutinho,Sérgio Melo,Tales Amorim,Ubiratan Pires,Vitor Camargo,Wagner Siqueira,Yuri Damasceno,Alan Frota," +
      "Bruno Teles,César Vilela,Diego Quirino,Emerson Prado,Flávio Marinho,Gustavo Pires,Hugo Sales,Ítalo Guedes," +
      "Jeferson Lobo,Lucas Ferraz,Mateus Galvão,Natan Cordeiro,Pedro Assunção,Rafael Dorneles,Samuel Portela,Thiago Ramos",
      150,
    ),
    numeroInicial: 1,
  },
  {
    barbearia: {
      slug: "porto",
      nome: "Barbearia do Porto",
      cidade: "Vila Bretas · Gov. Valadares",
      endereco: "Rua do Cais, 45 · Vila Bretas",
      cor: "#5fb3c9",
      logo_svg: logo("BP", "#5fb3c9"),
      nota: 4.9,
      avaliacoes: 58,
      expediente: semana([1, 2, 3, 4, 5, 6], 480, 1080),
      links: links("porto"),
      retorno_dias: 7,
      demo: true,
    },
    mimo: "sobrancelha grátis",
    barbeiros: [
      { nome: "Nando", cor: "#4f7cf3" },
      { nome: "Caíque", cor: "#e5484d" },
    ],
    servicos: [
      { chave: "corte", nome: "Corte", tipo: "Cabelo", preco: 40, min: 30 },
      { chave: "sobrancelha", nome: "Sobrancelha", tipo: "Barba e rosto", preco: 15, min: 15 },
      { chave: "barba", nome: "Barba", tipo: "Barba e rosto", preco: 35, min: 30 },
      { chave: "pigmentacao", nome: "Pigmentação", tipo: "Cabelo", preco: 55, min: 45 },
      { chave: "combo", nome: "Corte + Barba", tipo: "Combo", preco: 68, min: 60, itens: ["corte", "barba"] },
    ],
    planos: [],
    clientes: nomes(
      "Abel Nogueira,Benício Rangel,Cauã Figueira,Davi Monteiro,Enzo Carvalhal,Felipe Andrade,Geraldo Couto,Henrique Sodré," +
      "Isaac Meireles,Júlio Paranhos,Kleber Antunes,Luan Borges,Murilo Teixeira,Nilton Freire,Orlando Vidal,Pietro Lemos," +
      "Ramon Queiroga,Saulo Bastos,Túlio Henriques,Valter Simões,Wesley Fontes,Xavier Prates,André Pimentel,Bernardo Leal," +
      "Cristiano Rocha,Douglas Maia,Eduardo Reis,Francisco Nunes,Giovani Matos,Hélio Duarte,Ivan Cardoso,Joaquim Serra," +
      "Luciano Braga,Marcelo Viana,Nathan Coelho,Osmar Ribas,Renato Falcão,Silas Moreira,Tomás Aguiar,Vinícius Parreira",
      100,
    ),
    numeroInicial: 1001,
  },
];

export type DefAutomacao = {
  tipo: TipoAutomacao;
  modo: Modo;
  passos: Passo[] | PassoLembrete[];
  config: Record<string, string | number | boolean>;
};

/** Marca o passo que leva brinde; `gerarDemo` troca pelo `mimo` da barbearia. */
const MIMO = "mimo da casa";

export const AUTOMACOES: DefAutomacao[] = [
  {
    tipo: "lembrete",
    modo: "automatico",
    passos: [
      { nome: "Um dia antes", antesHoras: 24, modelo: "Oi, {nome}! Lembrete: {servicos} com o {barbeiro} em {data} às {hora}. Precisa remarcar? {link}" },
      { nome: "Duas horas antes", antesHoras: 2, modelo: "{nome}, é hoje às {hora} com o {barbeiro}. Te esperamos!" },
    ],
    config: {},
  },
  {
    tipo: "sumido",
    modo: "semi",
    passos: [
      {
        nome: "Saudade",
        aposDias: 0,
        modelo: "E aí, {nome}! Faz {dias_sem_vir} dias desde o último corte com o {barbeiro}. Bora marcar? {link}",
        mimo: null,
      },
      {
        nome: "Horário na mão",
        aposDias: 3,
        modelo: "{nome}, o {barbeiro} tem {horario_1} e {horario_2} livres. Quer que eu segure um pra você?",
        mimo: null,
      },
      {
        nome: "Última chamada",
        aposDias: 7,
        modelo: "Última dessa vez, {nome} 😄 Separei {mimo} pra você até {validade}. É só agendar: {link}",
        mimo: MIMO,
      },
    ],
    config: { padraoDias: 30, usarRitmo: true, naoChamarAssinantes: true, pausaDias: 60, horarioEnvio: "10:00" },
  },
  {
    tipo: "aniversario",
    modo: "automatico",
    passos: [
      {
        nome: "Parabéns",
        aposDias: 0,
        modelo: "Parabéns, {nome}! 🎉 Seu presente é {mimo}, vale até {validade}. É só agendar: {link}",
        mimo: MIMO,
      },
      {
        // 15 dias de validade: 10 depois do primeiro envio faltam 5
        nome: "Presente vencendo",
        aposDias: 10,
        modelo: "{nome}, seu presente ({mimo}) vence em {validade}. Bora marcar com o {barbeiro}? {link}",
        mimo: MIMO,
      },
    ],
    config: { validadeDias: 15, horarioEnvio: "10:00" },
  },
  {
    tipo: "plano_vencido",
    modo: "automatico",
    passos: [
      {
        nome: "Aviso",
        aposDias: 0,
        modelo: "Oi, {nome}! Seu plano {plano} venceu em {vencimento}. Valor do mês: {valor}. Como pagar: {como_pagar}",
        mimo: null,
      },
      {
        nome: "Plano parado",
        aposDias: 3,
        modelo: "{nome}, seus cortes do plano estão parados. É só renovar o {plano}: {como_pagar}",
        mimo: null,
      },
      {
        nome: "Última chamada",
        aposDias: 7,
        modelo: "{nome}, última mensagem sobre o {plano}. Quer falar com a barbearia ou cancelar o plano? É só responder aqui.",
        mimo: null,
      },
    ],
    config: { horarioEnvio: "10:00", comoPagar: "Pix ou dinheiro na barbearia" },
  },
];
