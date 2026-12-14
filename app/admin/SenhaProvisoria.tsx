import { CopiarLink } from "../painel/ajustes/CopiarLink";

/** A senha fica só na memória desta tela: fechou ou recarregou, só gerando outra. */
export function SenhaProvisoria({ senha }: { senha: string }) {
  return (
    <>
      <p className="mb-1.5 font-semibold">Senha provisória. Copie agora: ela não aparece de novo.</p>
      <CopiarLink link={senha} rotulo="Senha provisória" />
    </>
  );
}
