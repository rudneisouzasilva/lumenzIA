import "server-only";

import { alertAdmins } from "@/lib/alerts";
import { createAdminClient } from "@/lib/supabase/admin";
import { getClinicSender } from "@/lib/whatsapp/sender";

import { notifyStaff } from "./staff";

/**
 * Avisos de canal que caiu (WhatsApp ou Instagram): a clínica fica sabendo pelo celular, e-mail ou
 * WhatsApp da equipe, e a equipe LumenzIA por e-mail e em /admin/avisos. O mesmo problema avisa a
 * clínica no máximo uma vez por janela, para não virar enxurrada a cada mensagem que falha.
 */

/**
 * Erros da Meta que querem dizer "a conexão não vale mais" (e não um problema de uma mensagem só):
 * 190 token inválido, vencido ou retirado; 10 e 131005 permissão retirada; 131031 conta bloqueada.
 */
const LOST_CODES = new Set([190, 10, 131005, 131031]);

export function isConnectionLost(code: number | undefined) {
  return code !== undefined && LOST_CODES.has(code);
}

/** O código de erro que a Meta põe no corpo da resposta ({"error":{"code":190,...}}). */
export function metaErrorCode(body: string): number | undefined {
  try {
    const code = (JSON.parse(body) as { error?: { code?: unknown } }).error
      ?.code;
    return typeof code === "number" ? code : undefined;
  } catch {
    return undefined;
  }
}

type Channel = "whatsapp" | "instagram";

const NAMES: Record<Channel, string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
};

/** A clínica é avisada de novo só depois deste tempo, se o problema continuar. */
const CLINIC_WINDOW_MINUTES = 24 * 60;

/**
 * O canal caiu: avisa a clínica (uma vez por dia enquanto durar) e a equipe LumenzIA. Nunca lança
 * erro, para não atrapalhar quem chamou.
 */
export async function reportConnectionLost({
  clinicId,
  channel,
  detail,
  warning = false,
}: {
  clinicId: string;
  channel: Channel;
  /** O motivo técnico, sem dado de paciente. */
  detail: string;
  /** Ainda não caiu, mas vai cair se ninguém fizer nada (ex.: renovação do Instagram falhando). */
  warning?: boolean;
}) {
  const name = NAMES[channel];
  await alertAdmins({
    kind: "conexao",
    scope: warning ? `${channel}-renovacao` : channel,
    clinicId,
    detail: `${name}: ${detail}`,
  });

  try {
    const admin = createAdminClient();
    const key = `conexao-clinica:${warning ? "aviso" : "caiu"}:${channel}:${clinicId}`;
    const { data: claim, error } = await admin
      .rpc("claim_system_alert", {
        p_key: key,
        p_window_minutes: CLINIC_WINDOW_MINUTES,
      })
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!claim?.should_send) return;

    // Instagram caído ainda pode avisar pelo WhatsApp da clínica; WhatsApp caído, não.
    const sender =
      channel === "instagram"
        ? await getClinicSender(admin, clinicId).catch(() => null)
        : null;
    const url =
      channel === "whatsapp" ? "/painel/whatsapp" : "/painel/instagram";
    await notifyStaff(admin, clinicId, sender, {
      title: warning
        ? `${name} precisa ser conectado de novo`
        : `${name} desconectado`,
      url,
      params: warning
        ? [
            `A conexão do ${name} está perto de vencer`,
            `Conecte de novo em Painel > Conexões > ${name} nos próximos dias para a assistente continuar respondendo.`,
          ]
        : [
            `O ${name} da clínica foi desconectado`,
            `A assistente não consegue responder pelo ${name} até conectar de novo em Painel > Conexões > ${name}.`,
          ],
    });
  } catch (e) {
    console.error("[avisos] conexão caiu:", (e as Error).message);
  }
}

/** Para o envio do WhatsApp, que só conhece o número: acha a clínica e avisa. */
export async function reportWhatsappLost(
  phoneNumberId: string,
  detail: string,
) {
  try {
    const admin = createAdminClient();
    const { data: clinic } = await admin
      .from("clinics")
      .select("id")
      .eq("whatsapp_phone_number_id", phoneNumberId)
      .maybeSingle();
    if (!clinic) return;
    await reportConnectionLost({
      clinicId: clinic.id,
      channel: "whatsapp",
      detail,
    });
  } catch (e) {
    console.error("[avisos] WhatsApp caiu:", (e as Error).message);
  }
}

/** Para o envio do Instagram: marca a conta como desconectada e avisa. */
export async function reportInstagramLost(igUserId: string, detail: string) {
  try {
    const admin = createAdminClient();
    const { data: account } = await admin
      .from("instagram_accounts")
      .update({ status: "desconectado", last_error: detail.slice(0, 300) })
      .eq("ig_user_id", igUserId)
      .eq("status", "ativo")
      .select("clinic_id")
      .maybeSingle();
    if (!account) return; // já estava desconectada: o aviso já saiu
    await reportConnectionLost({
      clinicId: account.clinic_id,
      channel: "instagram",
      detail,
    });
  } catch (e) {
    console.error("[avisos] Instagram caiu:", (e as Error).message);
  }
}
