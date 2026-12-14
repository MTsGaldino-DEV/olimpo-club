"use client"; // assina o Realtime com a sessão do dono e relê a página no servidor

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { criarClienteNavegador } from "@/lib/supabase/navegador";
import { assinarMudancas } from "@/lib/tempo-real";

export function AoVivo({ barbeariaId, tabelas }: { barbeariaId: string; tabelas: ("agendamentos" | "conversas" | "mensagens")[] }) {
  const router = useRouter();
  const lista = tabelas.join(","); // texto: o array chega novo a cada releitura e refaria a assinatura

  useEffect(() => {
    let espera: ReturnType<typeof setTimeout>;
    const desfazer = assinarMudancas(
      criarClienteNavegador(),
      barbeariaId,
      lista.split(","),
      () => {
        // reiniciar a demonstração grava milhares de linhas: uma releitura só, depois que acalma
        clearTimeout(espera);
        espera = setTimeout(() => router.refresh(), 300);
      },
      (status, erro) => erro && console.warn("Tempo real indisponível:", status, erro.message),
    );
    return () => {
      clearTimeout(espera);
      desfazer();
    };
  }, [barbeariaId, lista, router]);

  return null;
}
