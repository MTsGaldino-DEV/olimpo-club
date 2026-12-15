// "Este aparelho": os ids marcados daqui, num cookie assinado por barbearia. Quem só sabe o número não os tem.
import { createHmac, timingSafeEqual } from "node:crypto";

const mac = (texto: string, chave: string) => createHmac("sha256", chave).update(texto).digest("base64url");

/** Guarda os 20 mais recentes (o último da lista é o mais novo). */
export function assinar(ids: string[], chave: string): string {
  const lista = ids.slice(-20);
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
const chaveDa = (loja: Loja) => `${process.env.SUPABASE_SECRET_KEY}:${loja.id}`;

export function idsDoAparelho(pedido: Request, loja: Loja): string[] {
  const inicio = `oc_${loja.slug}=`;
  const cookie = pedido.headers.get("cookie")?.split(/;\s*/).find((c) => c.startsWith(inicio));
  return ler(cookie?.slice(inicio.length), chaveDa(loja));
}

/** `Set-Cookie` que junta o horário novo aos que o aparelho já tinha. */
export function cookieDoAparelho(pedido: Request, loja: Loja, novoId: string): string {
  const valor = assinar([...idsDoAparelho(pedido, loja), novoId], chaveDa(loja));
  const seguro = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `oc_${loja.slug}=${valor}; Path=/api/${loja.slug}; Max-Age=31536000; HttpOnly; SameSite=Lax${seguro}`;
}
