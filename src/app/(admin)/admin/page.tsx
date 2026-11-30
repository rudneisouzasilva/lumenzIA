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

/** Fora do componente: o horário de agora não é parte da renderização. */
const daysAgo = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString();

const num = (n: number) => new Intl.NumberFormat("pt-BR").format(n);

async function Clients() {
  const { supabase } = await getAdminContext("clientes");
  const recent = daysAgo(3);
  const [clinics, instagram, google, clinicaExperts, integrations, drops] =
    await Promise.all([
      supabase.rpc("admin_clinics"),
      supabase.from("instagram_accounts").select("clinic_id, username, status"),
      supabase.from("google_accounts").select("clinic_id, status"),
      supabase.from("clinica_experts_accounts").select("clinic_id, status"),
      supabase.from("integrations").select("clinic_id, enabled, mode"),
      // Canais que caíram nos últimos dias (avisos de "conexao" em /admin/avisos).
      supabase
        .from("system_alert_log")
        .select("clinic_id, scope, created_at")
        .eq("kind", "conexao")
        .gte("created_at", recent)
        .order("created_at", { ascending: false }),
    ]);
  for (const res of [
    clinics,
    instagram,
    google,
    clinicaExperts,
    integrations,
    drops,
  ])
    if (res.error) throw new Error(res.error.message);

  const instagramBy = new Map(
    instagram
      .data!.filter((a) => a.status === "ativo")
      .map((a) => [a.clinic_id, a.username ? `@${a.username}` : "conectado"]),
  );
  const instagramDropped = new Set(
    instagram
      .data!.filter((a) => a.status === "desconectado")
      .map((a) => a.clinic_id),
  );
  const whatsappLost = new Map<string, string>();
  const instagramExpiring = new Set<string>();
  for (const d of drops.data!) {
    if (!d.clinic_id) continue;
    if (d.scope === "whatsapp" && !whatsappLost.has(d.clinic_id))
      whatsappLost.set(d.clinic_id, d.created_at);
    if (d.scope === "instagram-renovacao") instagramExpiring.add(d.clinic_id);
  }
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
    instagramDropped: instagramDropped.has(row.id),
    instagramExpiring: instagramExpiring.has(row.id) && instagramBy.has(row.id),
    // Só vale se o WhatsApp ainda é o mesmo de quando caiu (não foi tirado nem trocado).
    whatsappLostAt: row.whatsapp_phone_number_id
      ? (whatsappLost.get(row.id) ?? null)
      : null,
  }));
  // A clínica interna (LumenzIA Comercial) aparece na tabela, mas fica fora das contas e dos riscos.
  const clients = rows.filter((r) => !r.is_internal);
  const active = clients.filter(
    (r) => r.access !== "vencida" && r.access !== "sem",
  );

  const stats = [
    { icon: Building2, label: "Clínicas", value: clients.length },
    { icon: CreditCard, label: "Assinaturas em dia", value: active.length },
    {
      icon: Smartphone,
      label: "WhatsApp conectado",
      value: clients.filter((r) => r.whatsapp_phone_number_id).length,
    },
    {
      icon: AtSign,
      label: "Instagram conectado",
      value: clients.filter((r) => r.instagram).length,
    },
    {
      icon: CalendarDays,
      label: "Agenda em uso",
      value: clients.filter((r) => r.agenda && r.agendaEnabled).length,
    },
    {
      icon: Power,
      label: "Assistentes ligadas",
      value: clients.filter((r) => r.is_active).length,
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
      <AtRiskList rows={clients} />
      <ClinicsTable rows={rows} />
    </div>
  );
}
