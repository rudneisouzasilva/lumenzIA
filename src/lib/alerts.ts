import "server-only";

import { emailConfigured, sendEmail } from "@/lib/notifications/email";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Avisos por e-mail para a equipe LumenzIA quando algo grave quebra em produção, para não descobrir
 * pelo cliente. Vai para ALERT_EMAIL (se definido na Vercel) ou para os e-mails de quem tem
 * profiles.is_admin. O mesmo problema manda no máximo um e-mail por janela (tabela system_alerts,
 * migração 0034); o e-mail seguinte diz quantas vezes ele se repetiu no meio-tempo.
 *
 * Nunca lança erro e nunca leva dados de paciente: só a clínica, o tipo e o motivo técnico.
 */

export type AlertKind =
  | "ia" // a IA falhou ao responder um paciente
  | "entrega" // a mensagem não chegou no WhatsApp ou no Instagram
  | "mensagem" // erro ao processar uma mensagem recebida
  | "webhook" // aviso da Meta ou do Mercado Pago recusado (assinatura ou chave)
  | "tarefa" // uma tarefa automática (lembretes, retomadas, agenda, classificação) falhou
  | "pagamento" // aviso do Mercado Pago não processado
  | "conexao"; // o WhatsApp ou o Instagram de uma clínica caiu (ou está perto de cair)

const TITLES: Record<AlertKind, string> = {
  ia: "A IA falhou ao responder",
  entrega: "Mensagem não entregue",
  mensagem: "Erro ao processar mensagem recebida",
  webhook: "Aviso recusado no webhook",
  tarefa: "Tarefa automática falhou",
  pagamento: "Aviso de pagamento não processado",
  conexao: "Canal de uma clínica desconectado",
};

/** Quantas repetições do mesmo problema entram no histórico dentro de uma janela. */
const LOG_PER_WINDOW = 20;

/** Quanto esperar antes de mandar de novo o mesmo problema. */
const WINDOW_MINUTES: Record<AlertKind, number> = {
  ia: 60,
  entrega: 60,
  mensagem: 60,
  webhook: 360, // robôs da internet batem nos webhooks: só o suficiente para notar
  tarefa: 120,
  pagamento: 60,
  conexao: 24 * 60, // a clínica também é avisada; um e-mail por dia basta
};

const HINTS: Record<AlertKind, string> = {
  ia: "O paciente recebeu a mensagem de desculpas e a conversa foi para a equipe. Se repetir, confira o provedor da IA (Groq ou Gemini) e o limite de gastos.",
  entrega:
    "A Meta recusou a entrega. Causas comuns: janela de 24 horas fechada, número bloqueado pelo paciente, saldo ou forma de pagamento da conta do WhatsApp, ou token desconectado.",
  mensagem:
    "A mensagem chegou mas não foi processada. Veja o horário nos Logs da Vercel para o detalhe.",
  webhook:
    "Pode ser alguém de fora testando o endereço (normal de vez em quando). Se as mensagens pararam de chegar, confira as chaves na Vercel (META_APP_SECRET, INSTAGRAM_APP_SECRET, MP_WEBHOOK_SECRET, CRON_SECRET).",
  tarefa:
    "Lembretes, retomadas, sincronização da agenda ou classificação podem ter ficado para trás. Veja o horário nos Logs da Vercel.",
  pagamento:
    "Uma assinatura pode não ter sido ativada ou renovada. Confira a clínica em /admin e o painel do Mercado Pago.",
  conexao:
    "A clínica já foi avisada para conectar de novo no painel. Vale entrar em contato para ajudar: sem o canal, a assistente não responde por ele.",
};

export async function alertAdmins({
  kind,
  detail,
  clinicId,
  scope,
}: {
  kind: AlertKind;
  /** O motivo técnico, sem telefone, nome ou mensagem do paciente. */
  detail: string;
  clinicId?: string | null;
  /** Separa problemas do mesmo tipo (ex.: o nome da tarefa ou do webhook). */
  scope?: string;
}): Promise<void> {
  try {
    if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production")
      return; // prévias da Vercel não mandam e-mail
    const admin = createAdminClient();
    const key = [kind, scope, clinicId].filter(Boolean).join(":");
    const { data: claim, error } = await admin
      .rpc("claim_system_alert", {
        p_key: key.slice(0, 200),
        p_window_minutes: WINDOW_MINUTES[kind],
      })
      .maybeSingle();
    if (error) {
      // Sem a migração 0034 não há como segurar a repetição: melhor não mandar nada.
      console.error("[avisos] controle de repetição:", error.message);
      return;
    }
    const emailed = Boolean(claim?.should_send) && emailConfigured();

    // Histórico em /admin/avisos. Uma enxurrada do mesmo problema guarda só as primeiras
    // ocorrências de cada janela (a contagem completa vai no próximo e-mail).
    if (claim?.should_send || (claim?.repeats ?? 0) <= LOG_PER_WINDOW) {
      const { error: logError } = await admin.from("system_alert_log").insert({
        kind,
        scope: scope ?? "",
        clinic_id: clinicId ?? null,
        detail: detail.slice(0, 500),
        emailed,
      });
      if (logError) console.error("[avisos] histórico:", logError.message);
    }
    if (!emailed || !claim) return;

    const recipients = await alertRecipients(admin);
    if (!recipients.length) return;

    let clinicLine = "";
    if (clinicId) {
      const { data: clinic } = await admin
        .from("clinics")
        .select("name")
        .eq("id", clinicId)
        .maybeSingle();
      clinicLine = `Clínica: ${clinic?.name ?? "?"} (${clinicId})\n`;
    }

    const when = new Date().toLocaleString("pt-BR", {
      timeZone: "America/Sao_Paulo",
    });
    const repeats = claim.repeats
      ? `\nDesde o último aviso, aconteceu mais ${claim.repeats} ${claim.repeats === 1 ? "vez" : "vezes"}.\n`
      : "";
    const subject = `[LumenzIA] ${TITLES[kind]}${scope ? ` (${scope})` : ""}`;
    const text = [
      `${TITLES[kind]}`,
      "",
      `Quando: ${when} (horário de Brasília)`,
      clinicLine.trimEnd(),
      `Detalhe: ${detail.slice(0, 500)}`,
      repeats.trimEnd(),
      "",
      HINTS[kind],
      "",
      `Repetições deste mesmo problema ficam seguradas por ${WINDOW_MINUTES[kind]} minutos.`,
    ]
      .filter((line, i, all) => line !== "" || all[i - 1] !== "")
      .join("\n");

    await Promise.all(
      recipients.map((to) =>
        sendEmail({ to, subject, text }).catch((e) =>
          console.error("[avisos] e-mail:", (e as Error).message),
        ),
      ),
    );
  } catch (e) {
    console.error("[avisos] falhou:", (e as Error).message);
  }
}

async function alertRecipients(admin: ReturnType<typeof createAdminClient>) {
  const fixed = (process.env.ALERT_EMAIL ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (fixed.length) return fixed;
  const { data, error } = await admin.rpc("admin_alert_emails");
  if (error) {
    console.error("[avisos] destinatários:", error.message);
    return [];
  }
  return (data ?? []).filter(Boolean) as string[];
}
