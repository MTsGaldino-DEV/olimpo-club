/** Recebe o foco quando a tela troca: o botão tocado deixou de existir. Fora do componente para rodar só ao montar. */
const focar = (el: HTMLElement | null) => el?.focus();

export function Titulo({
  children,
  className = "mt-2.5 text-[26px] leading-[1.05] font-extrabold",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <h1 ref={focar} tabIndex={-1} className={`font-display outline-none ${className}`}>
      {children}
    </h1>
  );
}
