import { Suspense } from "react";
import type { Metadata } from "next";
import { BellRing } from "lucide-react";

import { NotificationSettingsForm } from "@/components/painel/notification-settings";
import { PageHeader, PanelCard, PanelSkeleton } from "@/components/painel/page";
import { RelationshipSettingsForm } from "@/components/painel/relationship-settings";
import { parseBookingFields } from "@/lib/booking-fields";
import { formatPhone } from "@/lib/format";
import { parseStaffChannels } from "@/lib/notifications/channels";
import { emailConfigured } from "@/lib/notifications/email";
import { getPanelContext } from "@/lib/painel/context";

export const metadata: Metadata = { title: "Lembretes e avisos" };

export default function NotificationsPage() {
  return (
    <>
      <PageHeader
        icon={BellRing}
        title="Lembretes e avisos"
        description="Quando e por onde o paciente recebe o lembrete do horário, e como a equipe fica sabendo que alguém precisa de atendimento."
      />
      <Suspense fallback={<PanelSkeleton />}>
        <Form />
      </Suspense>
    </>
  );
}

async function Form() {
  const { supabase, clinic } = await getPanelContext();
  const [{ data, error }, { data: integration }, { data: templates }] =
    await Promise.all([
      supabase
        .from("clinics")
        .select(
          "staff_alert_channels, staff_phone_numbers, staff_alert_email, reminder_by_email, booking_fields, feedback_enabled, google_review_url, birthday_enabled, birthday_message",
        )
        .eq("id", clinic.id)
        .single(),
      supabase
        .from("integrations")
        .select("reminder_hours_before")
        .eq("clinic_id", clinic.id)
        .maybeSingle(),
      supabase
        .from("message_templates")
        .select("purpose")
        .eq("clinic_id", clinic.id)
        .in("purpose", ["pos_atendimento", "aniversario"])
        .eq("status", "APPROVED"),
    ]);
  const approved = new Set((templates ?? []).map((t) => t.purpose));
  if (error) throw new Error(error.message);

  return (
    <div className="space-y-6">
      <PanelCard>
        <NotificationSettingsForm
          initial={{
            reminderHoursBefore: integration?.reminder_hours_before ?? 0,
            channels: parseStaffChannels(data.staff_alert_channels),
            phones: data.staff_phone_numbers.map(formatPhone),
            email: data.staff_alert_email ?? "",
            reminderByEmail: data.reminder_by_email,
          }}
          emailReady={emailConfigured()}
          bookingAsksEmail={
            parseBookingFields(data.booking_fields).email !== "desligado"
          }
        />
      </PanelCard>
      <PanelCard
        title="Relacionamento com o paciente"
        description="Mensagens automáticas depois do atendimento e no aniversário."
      >
        <RelationshipSettingsForm
          initial={{
            feedbackEnabled: data.feedback_enabled,
            googleReviewUrl: data.google_review_url,
            birthdayEnabled: data.birthday_enabled,
            birthdayMessage: data.birthday_message,
          }}
          feedbackTemplate={approved.has("pos_atendimento")}
          birthdayTemplate={approved.has("aniversario")}
        />
      </PanelCard>
    </div>
  );
}
