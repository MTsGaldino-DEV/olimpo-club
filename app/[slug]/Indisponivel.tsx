/** Barbearia suspensa: a área pública não mostra nada dela além disto. */
export function Indisponivel() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 text-center">
      <p role="alert">Agendamento indisponível no momento.</p>
    </main>
  );
}
