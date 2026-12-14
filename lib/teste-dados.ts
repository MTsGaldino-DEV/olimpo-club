import type { Servico } from "./tipos.ts";

export const S: Servico[] = [
  { id: "corte", nome: "Corte", tipo: "Cabelo", preco: 50, min: 30, itens: null },
  { id: "pezinho", nome: "Pezinho", tipo: "Cabelo", preco: 20, min: 15, itens: null },
  { id: "barba", nome: "Barba", tipo: "Barba e rosto", preco: 45, min: 30, itens: null },
  { id: "barbo", nome: "Barboterapia", tipo: "Barba e rosto", preco: 60, min: 45, itens: null },
  { id: "combo", nome: "Corte + Barba", tipo: "Combo", preco: 90, min: 60, itens: ["corte", "barba"] },
];
