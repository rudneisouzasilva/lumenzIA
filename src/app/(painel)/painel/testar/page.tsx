import { Suspense } from "react";
import type { Metadata } from "next";
import { FlaskConical } from "lucide-react";

import { PageHeader, PanelSkeleton } from "@/components/painel/page";
import { TestChat } from "@/components/painel/test-chat";
import { getPanelContext } from "@/lib/painel/context";
import { getClinicSettings } from "@/lib/painel/data";
import { getTestUsage } from "@/lib/test-usage";

export const metadata: Metadata = { title: "Testar assistente" };

// Vale para a Server Action da conversa: com a agenda, a IA pode precisar de algumas rodadas.
export const maxDuration = 60;

export default function TestPage() {
  return (
    <>
      <PageHeader
        icon={FlaskConical}
        title="Testar assistente"
        description="Converse como se fosse um paciente e veja como a assistente responderia no WhatsApp e no Instagram, com tudo o que está salvo no painel. As mensagens de teste não gastam a cota do plano."
      />
      <Suspense fallback={<PanelSkeleton />}>
        <Chat />
      </Suspense>
    </>
  );
}

async function Chat() {
  const { supabase, clinic } = await getPanelContext();
  const [settings, { data: integration }, usage] = await Promise.all([
    getClinicSettings(),
    supabase
      .from("integrations")
      .select("enabled, mode")
      .eq("clinic_id", clinic.id)
      .maybeSingle(),
    getTestUsage(clinic.id),
  ]);
  return (
    <TestChat
      assistantName={settings.assistant_name}
      clinicName={settings.name}
      agendaConnected={Boolean(integration?.enabled)}
      googleAgenda={Boolean(
        integration?.enabled && integration.mode === "google",
      )}
      initialUsage={usage}
    />
  );
}
