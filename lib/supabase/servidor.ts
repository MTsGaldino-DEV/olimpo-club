// Sessão do dono por cookies, em ações, rotas e componentes de servidor. Vale a RLS.
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

export async function criarClienteServidor(): Promise<SupabaseClient> {
  const loja = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => loja.getAll(),
      setAll: (lista) => {
        try {
          for (const { name, value, options } of lista) loja.set(name, value, options);
        } catch {
          // componente de servidor não grava cookie; quem renova a sessão é o proxy.ts
        }
      },
    },
  });
}
