"use client"; // limite de erro precisa ser componente de cliente

export default function Erro({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="flex min-h-[calc(100dvh-1.5rem)] flex-col items-center justify-center gap-4 bg-bg px-6 text-center text-text [--foco:#4f7cf3]">
      <h1 className="font-display text-xl font-extrabold">Algo deu errado. Tente de novo em instantes.</h1>
      <button type="button" onClick={() => retry()} className="cursor-pointer rounded-[10px] bg-text px-4 py-2 text-sm font-semibold text-white">
        Tentar de novo
      </button>
    </main>
  );
}
