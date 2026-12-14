import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { barbeariaDoSlug } from "./barbearia";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  return { title: (await barbeariaDoSlug((await params).slug)).nome };
}

export default async function AreaDoCliente({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { cor } = await barbeariaDoSlug((await params).slug);
  return (
    // 1.5rem: altura do aviso de demonstração
    <div style={{ "--accent": cor } as CSSProperties} className="flex min-h-[calc(100dvh-1.5rem)] flex-col bg-ink text-paper">
      <div className="mx-auto flex w-full max-w-[440px] flex-1 flex-col">{children}</div>
    </div>
  );
}
