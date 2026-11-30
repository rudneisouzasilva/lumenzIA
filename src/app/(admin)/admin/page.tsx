import { Suspense } from "react";
import type { Metadata } from "next";
import {
  AtSign,
  Building2,
  CalendarDays,
  CreditCard,
  MessageSquareText,
  Power,
  Smartphone,
} from "lucide-react";

import { AtRiskList } from "@/components/admin/at-risk";
import { ClinicsTable } from "@/components/admin/clinics-table";
import { PageHeader, PanelSkeleton } from "@/components/painel/page";
import { getAdminContext } from "@/lib/admin/context";
import { accessStatus, type ClientRow } from "@/lib/admin/clinics";

export const metadata: Metadata = { title: "Clientes" };

export default function ClientsPage() {
  return (
    <>
      <PageHeader
        icon={Building2}
        title="Clientes"
        description="Todas as clínicas, com assinatura, uso do plano, canais, agenda e assistente."
      />
      <Suspense fallback={<PanelSkeleton />}>
        <Clients />
      </Suspense>
    </>
  );
}

const num = (n: number) => new Intl.NumberFormat("pt-BR").format(n);

async function Clients() {
  const { supabase } = await getAdminContext();
  const [clinics, instagram, google, clinicaExperts, integrations] =
    await Promise.all([
      supabase.rpc("admin_clinics"),
      supabase.from("instagram_accounts").select("clinic_id, username, status"),
      supabase.from("google_accounts").select("clinic_id, status"),
      supabase.from("clinica_experts_accounts").select("clinic_id, status"),
      supabase.from("integrations").select("clinic_id, enabled, mode"),
    ]);
  for (const res of [clinics, instagram, google, clinicaExperts, integrations])
    if (res.error) throw new Error(res.error.message);

  const instagramBy = new Map(
    instagram
      .data!.filter((a) => a.status === "ativo")
      .map((a) => [a.clinic_id, a.username ? `@${a.username}` : "conectado"]),
  );
  const googleOn = new Set(
    google.data!.filter((a) => a.status === "ativo").map((a) => a.clinic_id),
  );
  const ceOn = new Set(
    clinicaExperts
      .data!.filter((a) => a.status === "ativo")
      .map((a) => a.clinic_id),
  );
  const enabledOn = new Set(
    integrations.data!.filter((i) => i.enabled).map((i) => i.clinic_id),
  );
  // Agenda feita pela equipe (webhook/API): só conta quando ligada.
  const customOn = new Set(
    integrations
      .data!.filter(
        (i) => i.enabled && (i.mode === "webhook" || i.mode === "custom"),
      )
      .map((i) => i.clinic_id),
  );

  const rows: ClientRow[] = clinics.data!.map((row) => ({
    ...row,
    access: accessStatus(row),
    instagram: instagramBy.get(row.id) ?? null,
    agenda: googleOn.has(row.id)
      ? "Google Agenda"
      : ceOn.has(row.id)
        ? "Clínica Experts"
        : customOn.has(row.id)
          ? "Agenda sob medida"
          : null,
    agendaEnabled: enabledOn.has(row.id),
  }));
  const active = rows.filter(
    (r) => r.access !== "vencida" && r.access !== "sem",
  );

  const stats = [
    { icon: Building2, label: "Clínicas", value: rows.length },
    { icon: CreditCard, label: "Assinaturas em dia", value: active.length },
    {
      icon: Smartphone,
      label: "WhatsApp conectado",
      value: rows.filter((r) => r.whatsapp_phone_number_id).length,
    },
    {
      icon: AtSign,
      label: "Instagram conectado",
      value: rows.filter((r) => r.instagram).length,
    },
    {
      icon: CalendarDays,
      label: "Agenda em uso",
      value: rows.filter((r) => r.agenda && r.agendaEnabled).length,
    },
    {
      icon: Power,
      label: "Assistentes ligadas",
      value: rows.filter((r) => r.is_active).length,
    },
    {
      icon: MessageSquareText,
      label: "Respostas da IA no ciclo",
      value: active.reduce((sum, r) => sum + (r.messages_used ?? 0), 0),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
        {stats.map((s) => (
          <div
            key={s.label}
            className="rounded-2xl border bg-card p-4 shadow-xs"
          >
            <s.icon className="size-5 text-primary" />
            <p className="mt-3 font-display text-2xl font-semibold tabular-nums">
              {num(s.value)}
            </p>
            <p className="text-xs text-muted-foreground">{s.label}</p>
          </div>
        ))}
      </div>
      <AtRiskList rows={rows} />
      <ClinicsTable rows={rows} />
    </div>
  );
}
