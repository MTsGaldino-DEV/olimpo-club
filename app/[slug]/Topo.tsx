export function Topo({ nome, logoSvg, cidade }: { nome: string; logoSvg: string; cidade?: string }) {
  return (
    <div className="flex items-center gap-2.5">
      {logoSvg && (
        // o SVG é texto editável: como imagem, script dentro dele não roda
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`data:image/svg+xml,${encodeURIComponent(logoSvg)}`} alt="" className="size-[34px] rounded-full" />
      )}
      <p className="text-sm font-bold">
        {nome}
        {cidade && <span className="block text-[11px] font-normal text-mute">{cidade}</span>}
      </p>
    </div>
  );
}
