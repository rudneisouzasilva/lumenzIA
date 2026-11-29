import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { phoneVariants } from "@/lib/format";
import type { Database, Json } from "@/lib/supabase/database.types";
import { sendText, type Sender } from "@/lib/whatsapp/client";
import { placeholderCount } from "@/lib/whatsapp/template-pack";
import { sendTemplateMessage, templateFor } from "@/lib/whatsapp/templates";

import { parseStaffChannels } from "./channels";
import { emailConfigured, sendEmail } from "./email";
import { pushToClinic } from "./push";

type Admin = SupabaseClient<Database>;

export type StaffAlert = {
  /** Assunto do e-mail, ex.: "Paciente pedindo atendimento". */
  title: string;
  /** As duas variáveis do template "aviso à equipe": {{1}} paciente ou assunto, {{2}} detalhes. */
  params: [string, string];
  /** Tela que o aviso no celular abre (padrão: Início do painel). */
  url?: string;
};

/**
 * Avisa a equipe pelos canais que a clínica escolheu (WhatsApp, por mensagem comum ou pelo template
 * "aviso à equipe",
 * e-mail pelo Resend). Cada canal falha sozinho, sem impedir os outros. `sender` é o WhatsApp da
 * clínica (null quando não está conectado).
 */
export async function notifyStaff(
  admin: Admin,
  clinicId: string,
  sender: Sender | null,
  alert: StaffAlert,
) {
  const { data: clinic } = await admin
    .from("clinics")
    .select(
      "name, staff_alert_channels, staff_phone_numbers, staff_last_inbound, staff_alert_email",
    )
    .eq("id", clinicId)
    .single()
    .throwOnError();
  const channels = parseStaffChannels(clinic.staff_alert_channels);

  // Aviso nos aparelhos com o painel instalado: sempre, independente dos canais escolhidos.
  try {
    await pushToClinic(admin, clinicId, {
      title: alert.title,
      body: "Toque para abrir o painel.",
      url: alert.url ?? "/painel",
    });
  } catch (e) {
    console.error("[avisos] celular:", (e as Error).message);
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");

  if (channels.includes("whatsapp") && sender) {
    await Promise.all(
      clinic.staff_phone_numbers.map(async (phone) => {
        try {
          await sendStaffWhatsapp(
            admin,
            clinicId,
            sender,
            phone,
            windowOpen(clinic.staff_last_inbound, phone),
            alert,
            appUrl,
          );
        } catch (e) {
          console.error("[avisos] WhatsApp da equipe:", (e as Error).message);
        }
      }),
    );
  }

  if (
    channels.includes("email") &&
    clinic.staff_alert_email &&
    emailConfigured()
  ) {
    try {
      await sendEmail({
        to: clinic.staff_alert_email,
        subject: `${alert.title} · ${clinic.name}`,
        text: [
          `Aviso da assistente LumenzIA para ${clinic.name}.`,
          "",
          `${alert.params[0]}`,
          `${alert.params[1]}`,
          "",
          appUrl
            ? `Abra o painel para responder: ${appUrl}/painel/atendimento`
            : "Abra o painel da LumenzIA para responder.",
        ].join("\n"),
      });
    } catch (e) {
      console.error("[avisos] e-mail da equipe:", (e as Error).message);
    }
  }
}

/**
 * Com a janela de 24 horas aberta, o aviso vai como mensagem comum (sem custo de modelo). Fora
 * dela, ou se a Meta recusar o texto, vai pelo modelo "aviso à equipe".
 */
async function sendStaffWhatsapp(
  admin: Admin,
  clinicId: string,
  sender: Sender,
  phone: string,
  inWindow: boolean,
  alert: StaffAlert,
  appUrl: string | undefined,
) {
  if (inWindow) {
    try {
      await sendText(
        sender,
        phone,
        [
          `🔔 ${alert.title}`,
          "",
          alert.params[0],
          alert.params[1],
          "",
          appUrl
            ? `Responder no painel: ${appUrl}/painel/atendimento`
            : "Confira no painel de atendimento.",
        ].join("\n"),
      );
      return;
    } catch (e) {
      // A Meta conta a janela pelo relógio dela: se já fechou, vai pelo modelo.
      console.warn(
        "[avisos] texto para a equipe recusado, usando o modelo:",
        (e as Error).message,
      );
    }
  }
  const template = await templateFor(admin, clinicId, "aviso_equipe");
  if (!template) {
    console.warn("[avisos] template de aviso à equipe não aprovado.");
    return;
  }
  // O modelo atual leva só o assunto (sem dados do paciente); as versões antigas, as duas variáveis.
  const params =
    placeholderCount(template.body) === 1 ? [alert.title] : alert.params;
  await sendTemplateMessage(sender, phone, template, params);
}

/**
 * Este número da equipe escreveu para o número da clínica nas últimas 24 horas? Então a Meta deixa
 * mandar mensagem comum para ele, sem modelo. Margem de 1 hora para não bater no limite.
 */
function windowOpen(lastInbound: Json, phone: string) {
  const map =
    lastInbound &&
    typeof lastInbound === "object" &&
    !Array.isArray(lastInbound)
      ? lastInbound
      : {};
  const since = Date.now() - 23 * 3600_000;
  return phoneVariants(phone).some((p) => {
    const at = map[p];
    return typeof at === "string" && new Date(at).getTime() > since;
  });
}

/**
 * Mensagem de um número da equipe para o número da clínica: a assistente não responde, mas a
 * janela de 24 horas desse número fica aberta para os próximos avisos.
 */
export async function recordStaffInbound(
  admin: Admin,
  clinicId: string,
  phone: string,
  at = new Date(),
) {
  const { data } = await admin
    .from("clinics")
    .select("staff_last_inbound")
    .eq("id", clinicId)
    .single()
    .throwOnError();
  const current =
    data.staff_last_inbound &&
    typeof data.staff_last_inbound === "object" &&
    !Array.isArray(data.staff_last_inbound)
      ? data.staff_last_inbound
      : {};
  await admin
    .from("clinics")
    .update({ staff_last_inbound: { ...current, [phone]: at.toISOString() } })
    .eq("id", clinicId)
    .throwOnError();
}
