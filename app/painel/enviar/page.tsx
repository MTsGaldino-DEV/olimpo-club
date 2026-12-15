import { redirect } from "next/navigation";
import { rodarAutomacoes } from "@/lib/servidor/automacoes";
import { barbeariaDoDono } from "@/lib/servidor/painel";
import { carregarFila } from "@/lib/servidor/painel-clientes";
import { Fila } from "./Fila";

export default async function EnviarHoje() {
  const { db, barbearia } = await barbeariaDoDono();
  // a demonstração envia sozinha: não tem fila
  if (barbearia.demo) redirect("/painel");
  // prepara o que venceu hoje; sem `enviar`, o motor não grava mensagem nenhuma em barbearia real
  await rodarAutomacoes(db, barbearia.id);
  return <Fila itens={await carregarFila(db, barbearia)} />;
}
