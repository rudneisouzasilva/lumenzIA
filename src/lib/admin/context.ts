import "server-only";

import { cache } from "react";
import type { User } from "@supabase/supabase-js";
import { notFound, redirect } from "next/navigation";

import { requireUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";

import { firstAllowedHref, type AdminSection } from "./areas";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Abas do /admin liberadas para quem está logado (o banco decide; vazio = não é da equipe). */
async function myAreas(supabase: Supabase): Promise<string[]> {
  const { data, error } = await supabase.rpc("admin_my_areas");
  if (error) {
    console.error("[admin] abas:", error.message);
    return [];
  }
  return data ?? [];
}

/**
 * A sessão passou pela verificação em duas etapas (código do app autenticador)? Sem ela, o banco
 * não libera nada do /admin (migração 0047); aqui a pessoa é levada para a tela do código.
 */
async function hasSecondFactor(supabase: Supabase) {
  const { data, error } =
    await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) {
    console.error("[admin] 2FA:", error.message);
    return false;
  }
  return data.currentLevel === "aal2";
}

/** Tela do código, voltando depois para onde a pessoa ia. */
export const SECOND_FACTOR_PATH = "/verificacao";

/** Memorizado por requisição: o menu e a página perguntam uma vez só. */
const getAdminSession = cache(async () => {
  const { supabase, user } = await requireUser("/admin");
  const [areas, mfa] = await Promise.all([
    myAreas(supabase),
    hasSecondFactor(supabase),
  ]);
  return {
    supabase,
    user,
    areas: mfa ? areas : [],
    needsMfa: !mfa && areas.length > 0,
  };
});

/**
 * Quem abre uma aba do painel da equipe: logado, da equipe LumenzIA e com essa aba liberada.
 * Quem não é da equipe recebe 404 (a área nem existe); quem é, mas sem a aba, vai para a primeira
 * aba que pode abrir. Lê cookies, então quem chama fica dentro de um <Suspense>.
 */
export async function getAdminContext(area: AdminSection | AdminSection[]) {
  const { supabase, user, areas, needsMfa } = await getAdminSession();
  if (needsMfa) redirect(`${SECOND_FACTOR_PATH}?next=/admin`);
  if (!areas.length) notFound();
  // Com uma lista, basta ter uma das abas (a página mostra só a parte de cada uma).
  const wanted = Array.isArray(area) ? area : [area];
  if (!wanted.some((a) => areas.includes(a)))
    redirect(firstAllowedHref(areas) ?? "/painel");
  return { supabase, user, areas };
}

/** Abas liberadas para quem está logado (para o menu). Vazio fora da equipe. */
export async function getAdminAreas() {
  return (await getAdminSession()).areas;
}

/** O mesmo para Server Actions: devolve o motivo em vez de redirecionar. */
export async function getAdminActionContext(
  area: AdminSection,
): Promise<{ error: string } | { supabase: Supabase; user: User }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Sua sessão expirou. Entre de novo." };
  const [areas, mfa] = await Promise.all([
    myAreas(supabase),
    hasSecondFactor(supabase),
  ]);
  if (!areas.length) return { error: "Acesso restrito à equipe LumenzIA." };
  if (!mfa)
    return {
      error: "Confirme o código do app autenticador para usar o admin.",
    };
  if (!areas.includes(area))
    return { error: "Você não tem acesso a esta parte do admin." };
  return { supabase, user };
}
