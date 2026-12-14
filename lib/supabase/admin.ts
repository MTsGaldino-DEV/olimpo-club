import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** Chave secreta: ignora a RLS. Toda consulta feita com ele tem de filtrar por barbearia. */
export function criarAdmin(): SupabaseClient {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
