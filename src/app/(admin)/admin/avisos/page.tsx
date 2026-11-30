import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { BellRing } from "lucide-react";

import { PageHeader, PanelCard, PanelSkeleton } from "@/components/painel/page";
import { getAdminContext } from "@/lib/admin/context";
import { formatDateTime } from "@/lib/format";

/** Fora do componente: o horário de agora não é parte da renderização. */
const currentTime = () => Date.now();

export const metadata: Metadata = { title: "Avisos de erro" };

/** Os mesmos títulos do e-mail (src/lib/alerts.ts). */
const KIND: Record<string, string> = {
  ia: "IA falhou",
  entrega: "Mensagem não entregue",
  mensagem: "Falha ao processar mensagem",
  webhook: "Webhook recusado",
  tarefa: "Tarefa automática",
  pagamento: "Pagamento",
  conexao: "Canal desconectado",
};

export default function AlertsPage() {
  return (
    <>
      <PageHeader
        icon={BellRing}
        title="Avisos de erro"
        description="Tudo o que deu erro grave nos últimos 90 dias, inclusive as repetições que não viraram e-mail. Sem dados de paciente."
      />
      <Suspense fallback={<PanelSkeleton />}>
        <Alerts />
      </Suspense>
    </>
  );
}

async function Alerts() {
  const { supabase } = await getAdminContext("avisos");
  const weekAgo = new Date(currentTime() - 7 * 86_400_000).toISOString();
  const [recentRes, weekRes] = await Promise.all([
    supabase
      .from("system_alert_log")
      .select("id, kind, scope, detail, emailed, created_at, clinics(id, name)")
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("system_alert_log")
      .select("kind, scope, clinic_id, clinics(name)")
      .gte("created_at", weekAgo)
      .limit(5000),
  ]);
  if (recentRes.error) throw new Error(recentRes.error.message);
  if (weekRes.error) throw new Error(weekRes.error.message);

  // O que mais se repetiu na semana: mesmo tipo, mesma origem, mesma clínica.
  const groups = new Map<
    string,
    { label: string; clinic: string; count: number }
  >();
  for (const a of weekRes.data) {
    const key = [a.kind, a.scope, a.clinic_id].join(":");
    const g = groups.get(key) ?? {
      label: `${KIND[a.kind] ?? a.kind}${a.scope ? ` (${a.scope})` : ""}`,
      clinic: a.clinics?.name ?? "",
      count: 0,
    };
    g.count++;
    groups.set(key, g);
  }
  const top = [...groups.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  return (
    <div className="space-y-6">
      <PanelCard title="O que mais se repetiu nos últimos 7 dias">
        {top.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhum erro grave na última semana.
          </p>
        ) : (
          <ul className="divide-y text-sm">
            {top.map((g) => (
              <li
                key={`${g.label}${g.clinic}`}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5"
              >
                <span className="font-medium">{g.label}</span>
                {g.clinic && (
                  <span className="text-muted-foreground">{g.clinic}</span>
                )}
                <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums">
                  {g.count}×
                </span>
              </li>
            ))}
          </ul>
        )}
      </PanelCard>

      <PanelCard title="Últimos avisos">
        {recentRes.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum aviso ainda.</p>
        ) : (
          <ul className="divide-y text-sm">
            {recentRes.data.map((a) => (
              <li key={a.id} className="space-y-1 py-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-medium">
                    {KIND[a.kind] ?? a.kind}
                    {a.scope && ` (${a.scope})`}
                  </span>
                  {a.clinics && (
                    <Link
                      href={`/admin/clinicas/${a.clinics.id}`}
                      className="text-primary hover:underline"
                    >
                      {a.clinics.name}
                    </Link>
                  )}
                  <span className="ml-auto text-xs text-muted-foreground">
                    {formatDateTime(a.created_at)}
                    {a.emailed ? " · e-mail enviado" : " · só registrado"}
                  </span>
                </div>
                <p className="text-xs break-words text-muted-foreground">
                  {a.detail}
                </p>
              </li>
            ))}
          </ul>
        )}
      </PanelCard>
    </div>
  );
}
