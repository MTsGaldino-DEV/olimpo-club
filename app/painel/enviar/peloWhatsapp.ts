// O clique que abre o WhatsApp. Só no navegador.
type Resultado = { ok: boolean; mensagem?: string; link?: string };

const BLOQUEADA = "O navegador bloqueou a janela do WhatsApp. Libere os pop-ups deste site e tente de novo.";

/**
 * A janela abre já no clique (depois de esperar o servidor o navegador bloquearia) e só então a ação grava; na
 * recusa ou na falha ela fecha. Sem janela nada é gravado: a mensagem contaria como enviada sem sair.
 */
export function peloWhatsapp(enviar: (acao: () => Promise<Resultado>) => void, acao: () => Promise<Resultado>) {
  const janela = window.open("", "_blank");
  if (!janela) return enviar(async () => ({ ok: false, mensagem: BLOQUEADA }));
  janela.opener = null;
  enviar(async () => {
    let link: string | undefined;
    try {
      const r = await acao();
      link = r.ok ? r.link : undefined;
      return r;
    } finally {
      if (link) janela.location.replace(link);
      else janela.close();
    }
  });
}
