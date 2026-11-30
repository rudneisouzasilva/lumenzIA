import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Wallet } from "lucide-react";

import { PageHeader, PanelCard, PanelSkeleton } from "@/components/painel/page";
import { getAdminContext } from "@/lib/admin/context";
import { isSubscriptionActive } from "@/lib/billing/active";
import { formatDateTime, formatPrice } from "@/lib/format";

/** Fora do componente: o horário de agora não é parte da renderização. */
const currentTime = () => Date.now();

export const metadata: Metadata = { title: "Faturamento" };

export default function BillingPage() {
  return (
    <>
      <PageHeader
        icon={Wallet}
        title="Faturamento"
        description="Receita mensal, quem paga, quem está em cortesia, cancelamentos e o que entrou nos últimos meses."
      />
      <Suspense fallback={<PanelSkeleton />}>
        <Billing />
      </Suspense>
    </>
  );
}

/** "2026-11" no horário de Brasília. */
const monthKey = (iso: string | number | Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  })
    .format(new Date(iso))
    .slice(0, 7);

const monthLabel = (key: string) =>
  capitalize(
    new Intl.DateTimeFormat("pt-BR", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${key}-15T12:00:00Z`)),
  );

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

async function Billing() {
  const { supabase } = await getAdminContext("faturamento");
  const sixMonthsAgo = new Date(currentTime() - 190 * 86_400_000).toISOString();
  const [subsRes, paymentsRes] = await Promise.all([
    supabase
      .from("subscriptions")
      .select(
        "id, clinic_id, status, is_grant, current_period_end, grace_until, updated_at, plans(name, price_cents), clinics(name, is_internal)",
      ),
    supabase
      .from("payments")
      .select(
        "id, amount_cents, status, created_at, subscriptions(clinic_id, clinics(name))",
      )
      .gte("created_at", sixMonthsAgo)
      .order("created_at", { ascending: false }),
  ]);
  if (subsRes.error) throw new Error(subsRes.error.message);
  if (paymentsRes.error) throw new Error(paymentsRes.error.message);
  // A clínica interna da LumenzIA não paga e não conta como cortesia.
  const subs = subsRes.data.filter((s) => !s.clinics?.is_internal);
  const payments = paymentsRes.data;

  const now = currentTime();
  const thisMonth = monthKey(now);
  const active = subs.filter((s) => isSubscriptionActive(s, now));
  const paying = active.filter((s) => !s.is_grant && s.status !== "pending");
  const renewing = paying.filter((s) => s.status === "authorized");
  const grants = active.filter((s) => s.is_grant);
  const inGrace = paying.filter(
    (s) =>
      s.grace_until &&
      Date.parse(s.grace_until) > now &&
      (!s.current_period_end || Date.parse(s.current_period_end) <= now),
  );
  const cancelledThisMonth = subs.filter(
    (s) =>
      !s.is_grant &&
      s.status === "cancelled" &&
      monthKey(s.updated_at) === thisMonth,
  );
  const mrr = renewing.reduce((sum, s) => sum + (s.plans?.price_cents ?? 0), 0);

  const approved = payments.filter((p) => p.status === "approved");
  const months: string[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date();
    d.setUTCDate(15);
    d.setUTCMonth(d.getUTCMonth() - i);
    months.push(monthKey(d));
  }
  const byMonth = new Map(months.map((m) => [m, 0]));
  for (const p of approved) {
    const k = monthKey(p.created_at);
    if (byMonth.has(k)) byMonth.set(k, byMonth.get(k)! + p.amount_cents);
  }
  const maxMonth = Math.max(1, ...byMonth.values());

  const stats = [
    { label: "Receita mensal (renovações ativas)", value: formatPrice(mrr) },
    {
      label: "Recebido neste mês",
      value: formatPrice(byMonth.get(thisMonth) ?? 0),
    },
    { label: "Clínicas pagantes", value: String(paying.length) },
    { label: "Em cortesia", value: String(grants.length) },
    { label: "Pagamento recusado", value: String(inGrace.length) },
    { label: "Cancelaram neste mês", value: String(cancelledThisMonth.length) },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {stats.map((s) => (
          <div
            key={s.label}
            className="rounded-2xl border bg-card p-4 shadow-xs"
          >
            <p className="font-display text-2xl font-semibold tabular-nums">
              {s.value}
            </p>
            <p className="text-xs text-muted-foreground">{s.label}</p>
          </div>
        ))}
      </div>

      <PanelCard title="Recebido por mês">
        <ul className="space-y-2 text-sm">
          {months.map((m) => {
            const v = byMonth.get(m) ?? 0;
            return (
              <li
                key={m}
                className="grid grid-cols-[8rem_1fr_6rem] items-center gap-3"
              >
                <span className="text-muted-foreground">{monthLabel(m)}</span>
                <span className="h-2 overflow-hidden rounded-full bg-muted">
                  <span
                    className="block h-full rounded-full bg-primary"
                    style={{ width: `${(v / maxMonth) * 100}%` }}
                  />
                </span>
                <span className="text-right tabular-nums">
                  {formatPrice(v)}
                </span>
              </li>
            );
          })}
        </ul>
      </PanelCard>

      <div className="grid gap-6 lg:grid-cols-2">
        <PanelCard title="Pagantes">
          <ClinicList
            items={paying.map((s) => ({
              id: s.clinic_id,
              name: s.clinics?.name ?? "?",
              detail: `${s.plans?.name ?? "Plano"} · ${formatPrice(s.plans?.price_cents ?? 0)}${s.status === "cancelled" ? " · renovação cancelada" : ""}`,
            }))}
            empty="Nenhuma clínica pagando ainda."
          />
        </PanelCard>
        <PanelCard title="Em cortesia">
          <ClinicList
            items={grants.map((s) => ({
              id: s.clinic_id,
              name: s.clinics?.name ?? "?",
              detail: `até ${s.current_period_end ? formatDateTime(s.current_period_end) : "—"}`,
            }))}
            empty="Nenhuma cortesia ativa."
          />
        </PanelCard>
      </div>

      <PanelCard title="Últimas cobranças">
        {payments.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhuma cobrança nos últimos 6 meses.
          </p>
        ) : (
          <ul className="divide-y text-sm">
            {payments.slice(0, 30).map((p) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5"
              >
                <span className="w-36 text-muted-foreground">
                  {formatDateTime(p.created_at)}
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {p.subscriptions?.clinics?.name ?? "?"}
                </span>
                <span className="tabular-nums">
                  {formatPrice(p.amount_cents)}
                </span>
                <span
                  className={
                    p.status === "approved"
                      ? "rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-600 dark:text-emerald-400"
                      : p.status === "refunded"
                        ? "rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
                        : "rounded-full bg-destructive/10 px-2 py-0.5 text-xs text-destructive"
                  }
                >
                  {p.status === "approved"
                    ? "Aprovada"
                    : p.status === "refunded"
                      ? "Devolvida"
                      : "Recusada"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </PanelCard>
    </div>
  );
}

function ClinicList({
  items,
  empty,
}: {
  items: { id: string; name: string; detail: string }[];
  empty: string;
}) {
  if (!items.length)
    return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="divide-y text-sm">
      {items.map((i) => (
        <li key={i.id}>
          <Link
            href={`/admin/clinicas/${i.id}`}
            className="flex flex-wrap justify-between gap-2 py-2.5 hover:text-primary"
          >
            <span className="font-medium">{i.name}</span>
            <span className="text-muted-foreground">{i.detail}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
