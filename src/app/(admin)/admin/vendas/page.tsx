import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import {
  CalendarClock,
  Gauge,
  Gift,
  Handshake,
  Sparkles,
  Trophy,
  UserPlus,
} from "lucide-react";

import {
  SalesBoard,
  type SalesRow,
  type TeamOption,
} from "@/components/admin/sales-board";
import { PageHeader, PanelSkeleton } from "@/components/painel/page";
import { toSellerLimits } from "@/lib/admin/coupons";
import { getAdminContext } from "@/lib/admin/context";
import { isContactDue, salesStage, usageGaps } from "@/lib/admin/sales";

export const metadata: Metadata = { title: "Vendas" };

export default function SalesPage() {
  return (
    <>
      <PageHeader
        icon={Handshake}
        title="Vendas"
        description="Quem se cadastrou e não assinou, quem está em cortesia, quem cancelou e quem paga. Veja quem não aproveita o sistema (canais, agenda, conversas e acesso ao painel) e marque quem cuida de cada clínica, o próximo contato e quem vendeu. Não mostra dados de pacientes."
      />
      <Suspense fallback={<PanelSkeleton />}>
        <Sales />
      </Suspense>
    </>
  );
}

/** Fora do componente: o horário de agora não é parte da renderização. */
const currentTime = () => Date.now();

const monthKey = (iso: string | number) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  })
    .format(new Date(iso))
    .slice(0, 7);

async function Sales() {
  const { supabase, user, areas } = await getAdminContext("vendas");
  const [salesRes, teamRes, limitsRes] = await Promise.all([
    supabase.rpc("admin_sales"),
    supabase
      .from("profiles")
      .select("id, full_name")
      .eq("is_admin", true)
      .order("full_name"),
    supabase.rpc("admin_seller_limits_get"),
  ]);
  if (salesRes.error) throw new Error(salesRes.error.message);
  if (teamRes.error) throw new Error(teamRes.error.message);
  if (limitsRes.error) throw new Error(limitsRes.error.message);
  const limits = toSellerLimits(limitsRes.data?.[0]);

  const now = currentTime();
  const team: TeamOption[] = teamRes.data.map((p) => ({
    id: p.id,
    name: p.full_name?.trim() || "Sem nome",
  }));
  const rows: SalesRow[] = salesRes.data.map((r) => {
    const base = {
      id: r.id,
      name: r.name,
      createdAt: r.created_at,
      ownerName: r.owner_name,
      ownerEmail: r.owner_email,
      ownerPhone: r.owner_phone,
      planName: r.plan_name,
      periodEnd: r.current_period_end,
      stage: salesStage(r, now),
      whatsapp: r.whatsapp_connected,
      instagram: r.instagram_connected,
      assistantOn: r.assistant_on,
      agendaConnected: r.agenda_connected,
      agendaInUse: r.agenda_in_use,
      messagesUsed: r.messages_used,
      messageQuota: r.message_quota,
      lastMessageAt: r.last_message_at,
      lastPanelAccess: r.last_panel_access,
      assignedTo: r.assigned_to,
      nextContactOn: r.next_contact_on,
      note: r.note,
      soldBy: r.sold_by,
    };
    return { ...base, gaps: usageGaps(base, now) };
  });

  const since = (days: number) =>
    rows.filter((r) => now - Date.parse(r.createdAt) < days * 86_400_000)
      .length;
  const thisMonth = monthKey(now);
  const soldThisMonth = salesRes.data.filter(
    (r) => r.sold_by && r.sold_at && monthKey(r.sold_at) === thisMonth,
  );
  const bySeller = new Map<string, number>();
  for (const r of soldThisMonth)
    bySeller.set(r.sold_by!, (bySeller.get(r.sold_by!) ?? 0) + 1);
  const ranking = [...bySeller.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(
      ([id, n]) =>
        `${team.find((t) => t.id === id)?.name ?? "Alguém da equipe"}: ${n}`,
    )
    .join(" · ");

  const stats = [
    { icon: UserPlus, label: "Cadastros em 7 dias", value: since(7) },
    { icon: UserPlus, label: "Cadastros em 30 dias", value: since(30) },
    {
      icon: Gift,
      label: "Em cortesia",
      value: rows.filter((r) => r.stage === "cortesia").length,
    },
    {
      icon: Sparkles,
      label: "Pagantes",
      value: rows.filter((r) => r.stage === "pagante" || r.stage === "cancelou")
        .length,
    },
    {
      icon: CalendarClock,
      label: "Contatos para hoje",
      value: rows.filter((r) => isContactDue(r.nextContactOn, now)).length,
    },
    {
      icon: Gauge,
      label: "Pouco uso",
      value: rows.filter((r) => r.gaps.length > 0).length,
    },
    { icon: Trophy, label: "Vendas no mês", value: soldThisMonth.length },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-7">
        {stats.map((s) => (
          <div
            key={s.label}
            className="rounded-2xl border bg-card p-4 shadow-xs"
          >
            <s.icon className="size-5 text-primary" />
            <p className="mt-3 font-display text-2xl font-semibold tabular-nums">
              {s.value}
            </p>
            <p className="text-xs text-muted-foreground">{s.label}</p>
          </div>
        ))}
      </div>
      {ranking && (
        <p className="text-sm text-muted-foreground">
          <Trophy className="mr-1.5 inline size-4 text-primary" />
          Vendas deste mês por pessoa: {ranking}
        </p>
      )}
      <div className="rounded-2xl border border-dashed bg-muted/30 p-4 text-sm text-muted-foreground">
        Leads que ainda não criaram conta ficam no Funil da clínica{" "}
        <span className="font-medium text-foreground">LumenzIA Comercial</span>,
        onde a IA atende o WhatsApp e o Instagram da LumenzIA.
        {areas.includes("apresentacao") && (
          <>
            {" "}
            Para mostrar o sistema numa reunião, use a{" "}
            <Link
              href="/admin/apresentacao"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Apresentação
            </Link>
            .
          </>
        )}
      </div>
      <SalesBoard rows={rows} team={team} me={user.id} limits={limits} />
    </div>
  );
}
