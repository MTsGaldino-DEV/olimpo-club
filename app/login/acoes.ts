"use server";

import { redirect } from "next/navigation";
import { ehAdmin } from "@/lib/servidor/admin";
import { criarClienteServidor } from "@/lib/supabase/servidor";

export async function entrar(form: FormData) {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: String(form.get("email") ?? ""),
    password: String(form.get("senha") ?? ""),
  });
  redirect(error ? "/login?erro=1" : ehAdmin(data.user) ? "/admin" : "/painel");
}

export async function sair() {
  const supabase = await criarClienteServidor();
  await supabase.auth.signOut();
  redirect("/login");
}
