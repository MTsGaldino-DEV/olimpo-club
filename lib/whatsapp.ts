/** Abre a conversa no WhatsApp de quem clica. `numero` é DDD + número, sem o 55 (como o banco guarda). */
export const linkWhatsapp = (numero: string, texto?: string): string =>
  `https://wa.me/55${numero}${texto ? `?text=${encodeURIComponent(texto)}` : ""}`;
