// "Este aparelho": os ids marcados daqui, num cookie assinado por barbearia. Quem só sabe o número não os tem.
import { createHmac, timingSafeEqual } from "node:crypto";

const mac = (texto: string, chave: string) => createHmac("sha256", chave).update(texto).digest("base64url");

// "_" não existe em UUID: o cadastro criado pelo aparelho não se confunde com um horário
const CADASTRO = "c_";
export const cadastro = (clienteId: string) => `${CADASTRO}${clienteId}`;

/** Guarda os 20 horários e os 20 cadastros mais recentes: um não empurra o outro para fora. */
export function assinar(ids: string[], chave: string): string {
  const lista = [
    ...ids.filter((id) => id.startsWith(CADASTRO)).slice(-20),
    ...ids.filter((id) => !id.startsWith(CADASTRO)).slice(-20),
  ];
  return [...lista, mac(lista.join("."), chave)].join(".");
}

/** Valor ausente ou que não foi assinado com a chave: lista vazia. */
export function ler(valor: string | undefined, chave: string): string[] {
  const ids = valor?.split(".") ?? [];
  const recebido = Buffer.from(ids.pop() ?? "");
  const certo = Buffer.from(mac(ids.join("."), chave));
  return recebido.length === certo.length && timingSafeEqual(recebido, certo) ? ids : [];
}

type Loja = { id: string; slug: string };

// o id da barbearia entra na chave: lista assinada para uma não vale em outra
function chaveDa(loja: Loja) {
  const segredo = process.env.SUPABASE_SECRET_KEY;
  if (!segredo) throw new Error("SUPABASE_SECRET_KEY não definida"); // sem ela, qualquer um assinaria o cookie
  return `${segredo}:${loja.id}`;
}

export function idsDoAparelho(pedido: Request, loja: Loja): string[] {
  const inicio = `oc_${loja.slug}=`;
  const cookie = pedido.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith(inicio));
  return ler(cookie?.slice(inicio.length), chaveDa(loja));
}

/** `Set-Cookie` que junta os ids novos aos que o aparelho já tinha. */
export function cookieDoAparelho(pedido: Request, loja: Loja, novos: string[]): string {
  const valor = assinar([...idsDoAparelho(pedido, loja), ...novos], chaveDa(loja));
  const seguro = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `oc_${loja.slug}=${valor}; Path=/api/${loja.slug}; Max-Age=31536000; HttpOnly; SameSite=Lax${seguro}`;
}
