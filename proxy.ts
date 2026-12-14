// Renova a sessão do dono e barra quem não entrou. A proteção dos dados é a RLS, não isto.
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  let resposta = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (lista, cabecalhos) => {
          for (const { name, value } of lista) request.cookies.set(name, value);
          resposta = NextResponse.next({ request });
          for (const { name, value, options } of lista) resposta.cookies.set(name, value, options);
          for (const [nome, valor] of Object.entries(cabecalhos ?? {})) resposta.headers.set(nome, valor);
        },
      },
    },
  );

  const { data } = await supabase.auth.getClaims();
  if (data?.claims) return resposta;

  const destino = NextResponse.redirect(new URL("/login", request.url));
  for (const cookie of resposta.cookies.getAll()) destino.cookies.set(cookie);
  return destino;
}

export const config = { matcher: "/painel/:path*" };
