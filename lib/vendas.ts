/** Link do WhatsApp de quem vende. `numero` é DDD + número, sem o 55; sem 10 ou 11 dígitos não há link. */
export function linkVendas(numero: string | undefined, texto: string): string | null {
  const digitos = (numero ?? "").replace(/\D/g, "");
  return /^\d{10,11}$/.test(digitos) ? `https://wa.me/55${digitos}?text=${encodeURIComponent(texto)}` : null;
}
