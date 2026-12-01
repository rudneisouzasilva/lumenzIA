"use server";

import { normalizeTypedPhone } from "@/lib/format";
import { redirect } from "next/navigation";

import { getAppUrl, safeNextPath } from "@/lib/app-url";
import { panelRedirect } from "@/lib/auth/panel-access";
import {
  forgotPasswordSchema,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
  type FormResult,
} from "@/lib/auth/validation";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const notConfigured: FormResult = {
  ok: false,
  error: "O login ainda não está configurado neste ambiente.",
};

/** Traduz os erros do Supabase Auth para mensagens que a pessoa entende. */
function authErrorMessage(error: { code?: string; message: string }) {
  switch (error.code) {
    case "invalid_credentials":
      return "E-mail ou senha incorretos.";
    case "email_not_confirmed":
      return "Confirme seu e-mail pelo link que enviamos antes de entrar.";
    case "user_already_exists":
    case "email_exists":
      return "Já existe uma conta com este e-mail. Tente entrar.";
    case "weak_password":
      return "Senha fraca: use pelo menos 8 caracteres, misturando letras e números.";
    case "same_password":
      return "A nova senha precisa ser diferente da atual.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.";
    case "email_address_invalid":
      return "Este e-mail não é aceito. Confira se digitou certo ou use outro.";
    case "email_address_not_authorized":
      return "Ainda não conseguimos enviar e-mail para este endereço. Fale com a gente pelo WhatsApp.";
    case "signup_disabled":
      return "Novos cadastros estão desativados no momento.";
    default:
      console.error("[auth]", error.code, error.message);
      return "Não foi possível concluir agora. Tente novamente em instantes.";
  }
}

/**
 * Depois de um login que falhou: o e-mail tem cadastro? (por exemplo, a clínica foi excluída no
 * /admin). Contar isso não revela nada novo, porque o cadastro já diz "Já existe uma conta com
 * este e-mail". Na dúvida (erro ou chave do servidor ausente), responde que tem, e o login mostra
 * a mensagem de sempre.
 */
async function emailIsRegistered(email: string): Promise<boolean> {
  try {
    const { data, error } = await createAdminClient().rpc(
      "auth_email_registered",
      { p_email: email },
    );
    if (error) {
      console.error("[auth] auth_email_registered:", error.message);
      return true;
    }
    return data !== false;
  } catch (e) {
    console.error("[auth] auth_email_registered:", e);
    return true;
  }
}

const NOT_REGISTERED_MESSAGE =
  "Não encontramos cadastro com este e-mail. Confira se digitou certo ou crie sua conta.";

function invalid(): FormResult {
  return { ok: false, error: "Confira os campos destacados." };
}

export async function signIn(
  input: unknown,
  next?: string,
): Promise<FormResult> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) return invalid();
  if (!isSupabaseConfigured) return notConfigured;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (
      error.code === "invalid_credentials" &&
      !(await emailIsRegistered(parsed.data.email))
    ) {
      return { ok: false, error: NOT_REGISTERED_MESSAGE, notRegistered: true };
    }
    return { ok: false, error: authErrorMessage(error) };
  }

  // Já manda direto para o lugar certo: o redirect do proxy depois de uma Server Action deixa
  // a tela presa (a URL fica em /painel com a página de outra rota).
  const target = safeNextPath(next);
  const blocked =
    target === "/painel" || target.startsWith("/painel/")
      ? await panelRedirect(supabase, data.user.id, target)
      : null;
  const destination = blocked ?? target;
  // Equipe LumenzIA indo para o /admin: primeiro o código do app autenticador (2FA). Vai direto
  // para a tela do código pelo mesmo motivo acima (o redirect do proxy prenderia a tela).
  if (destination === "/admin" || destination.startsWith("/admin/")) {
    const { data: isTeam } = await supabase.rpc("is_lumenzia_team");
    if (isTeam)
      redirect(`/verificacao?next=${encodeURIComponent(destination)}`);
  }
  redirect(destination);
}

/**
 * Cria a conta. O nome da clínica vai em options.data: o gatilho do banco (handle_new_user) cria o
 * perfil e a clínica, com a pessoa como dona.
 */
export async function signUp(
  input: unknown,
  planCode?: string,
  couponCode?: string,
): Promise<FormResult> {
  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success) return invalid();
  if (!isSupabaseConfigured) return notConfigured;

  const { email, password, fullName, clinicName, phone } = parsed.data;
  // Cupom do link de cadastro (/cadastro?cupom=CÓDIGO): aparece pronto para usar na assinatura.
  const coupon = couponCode
    ?.trim()
    .toUpperCase()
    .match(/^[A-Z0-9-]{3,30}$/)?.[0];
  const query = new URLSearchParams();
  if (planCode) query.set("plano", planCode);
  if (coupon) query.set("cupom", coupon);
  const next = query.size ? `/assinatura?${query}` : "/assinatura";

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${await getAppUrl()}/auth/confirm?next=${encodeURIComponent(next)}`,
      data: {
        full_name: fullName,
        clinic_name: clinicName,
        phone: normalizeTypedPhone(phone),
        ...(coupon ? { coupon_code: coupon } : {}),
      },
    },
  });
  if (error) return { ok: false, error: authErrorMessage(error) };

  // Com a confirmação de e-mail ligada, o Supabase não diz se o e-mail já existia: devolve um
  // usuário sem identidades.
  if (data.user && data.user.identities?.length === 0) {
    return {
      ok: false,
      error: "Já existe uma conta com este e-mail. Tente entrar.",
    };
  }

  // Confirmação de e-mail desligada no Supabase: já entra direto.
  if (data.session) redirect(next);

  return { ok: true };
}

export async function requestPasswordReset(
  input: unknown,
): Promise<FormResult> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) return invalid();
  if (!isSupabaseConfigured) return notConfigured;

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(
    parsed.data.email,
    {
      redirectTo: `${await getAppUrl()}/auth/confirm?next=/redefinir-senha`,
    },
  );
  // Não conta se o e-mail existe ou não: a resposta é sempre a mesma, exceto por limite de envio.
  if (error && error.code?.startsWith("over_")) {
    return { ok: false, error: authErrorMessage(error) };
  }
  if (error) console.error("[auth] reset:", error.code, error.message);
  return { ok: true };
}

export async function updatePassword(input: unknown): Promise<FormResult> {
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) return invalid();
  if (!isSupabaseConfigured) return notConfigured;

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });
  if (error) {
    if (error.code === "session_not_found" || error.status === 401) {
      return {
        ok: false,
        error: "O link expirou. Peça um novo em “Esqueci minha senha”.",
      };
    }
    return { ok: false, error: authErrorMessage(error) };
  }
  redirect("/assinatura?senha=alterada");
}

export async function signOut() {
  if (isSupabaseConfigured) {
    const supabase = await createClient();
    // Cupom de desconto aplicado e não usado sai junto: quem voltar digita de novo.
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      try {
        const admin = createAdminClient();
        const { data: owned } = await admin
          .from("clinic_members")
          .select("clinic_id")
          .eq("user_id", user.id)
          .eq("role", "owner");
        if (owned?.length)
          await admin
            .from("clinics")
            .update({ pending_coupon_id: null, pending_coupon_at: null })
            .in(
              "id",
              owned.map((m) => m.clinic_id),
            );
      } catch (e) {
        console.error("[sair] cupom:", (e as Error).message);
      }
    }
    await supabase.auth.signOut();
  }
  redirect("/entrar");
}
