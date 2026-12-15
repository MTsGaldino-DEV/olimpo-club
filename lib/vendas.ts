import { limparWhatsapp } from "./horarios.ts";
import { linkWhatsapp } from "./whatsapp.ts";

/** Link do WhatsApp de quem vende. `numero` é DDD + número, com ou sem o 55; incompleto não há link. */
export function linkVendas(numero: string | undefined, texto: string): string | null {
  const digitos = limparWhatsapp(numero ?? "");
  return digitos ? linkWhatsapp(digitos, texto) : null;
}
