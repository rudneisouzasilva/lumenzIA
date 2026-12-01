import { Suspense } from "react";
import type { Metadata } from "next";
import { TicketPercent } from "lucide-react";

import {
  CouponForm,
  CouponList,
  DiscountList,
} from "@/components/admin/coupons";
import { PageHeader, PanelCard, PanelSkeleton } from "@/components/painel/page";
import {
  limitsText,
  toSellerLimits,
  type CouponRow,
  type DiscountRow,
} from "@/lib/admin/coupons";
import { getAdminContext } from "@/lib/admin/context";
import { INTERNAL_PLAN_CODE } from "@/lib/admin/sales";

export const metadata: Metadata = { title: "Cupons e descontos" };

export default function CouponsPage() {
  return (
    <>
      <PageHeader
        icon={TicketPercent}
        title="Cupons e descontos"
        description="Crie cupons e links para clínicas novas (dias grátis ou desconto por alguns meses), acompanhe os descontos dados pela aba Vendas e veja o resultado de cada vendedor. Acima da margem de quem pede, o pedido espera a aprovação do dono."
      />
      <Suspense fallback={<PanelSkeleton />}>
        <Coupons />
      </Suspense>
    </>
  );
}

const currentTime = () => Date.now();

const monthKey = (iso: string | number) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  })
    .format(new Date(iso))
    .slice(0, 7);

async function Coupons() {
  const { supabase, user, areas } = await getAdminContext("vendas");
  const isOwner = areas.includes("equipe");
  const [limitsRes, couponsRes, discountsRes, plansRes, salesRes, teamRes] =
    await Promise.all([
      supabase.rpc("admin_seller_limits_get"),
      supabase.rpc("admin_coupons"),
      supabase.rpc("admin_discounts"),
      supabase
        .from("plans")
        .select("code, name, price_cents")
        .eq("active", true)
        .neq("code", INTERNAL_PLAN_CODE)
        .order("price_cents"),
      supabase.rpc("admin_sales"),
      supabase
        .from("profiles")
        .select("id, full_name")
        .eq("is_admin", true)
        .order("full_name"),
    ]);
  for (const r of [
    limitsRes,
    couponsRes,
    discountsRes,
    plansRes,
    salesRes,
    teamRes,
  ])
    if (r.error) throw new Error(r.error.message);

  const limits = toSellerLimits(limitsRes.data?.[0]);
  const now = currentTime();
  const plans = (plansRes.data ?? []).map((p) => ({
    code: p.code,
    name: p.name,
  }));
  const coupons: CouponRow[] = (couponsRes.data ?? []).map((c) => ({
    id: c.id,
    code: c.code,
    kind: c.kind as CouponRow["kind"],
    grantDays: c.grant_days,
    grantPlanName: c.grant_plan_name,
    percent: c.percent_off,
    months: c.months,
    planCodes: c.plan_codes,
    expiresAt: c.expires_at,
    expired: c.expires_at != null && Date.parse(c.expires_at) < now,
    maxUses: c.max_uses,
    uses: c.uses,
    status: c.status as CouponRow["status"],
    note: c.note,
    createdBy: c.created_by,
    createdByName: c.created_by_name?.trim() || "Alguém da equipe",
    createdAt: c.created_at,
    paying: Number(c.paying),
  }));
  const discounts: DiscountRow[] = (discountsRes.data ?? []).map((d) => ({
    id: d.id,
    clinicName: d.clinic_name,
    kind: d.kind as DiscountRow["kind"],
    percent: d.percent,
    months: d.months,
    days: d.days,
    note: d.note,
    status: d.status as DiscountRow["status"],
    error: d.error,
    requestedBy: d.requested_by,
    requestedByName: d.requested_by_name?.trim() || "Alguém da equipe",
    createdAt: d.created_at,
  }));

  const pendingCoupons = coupons.filter((c) => c.status === "pendente");
  const pendingDiscounts = discounts.filter((d) => d.status === "pendente");
  const otherCoupons = coupons.filter((c) => c.status !== "pendente");
  const otherDiscounts = discounts.filter((d) => d.status !== "pendente");

  // Resultado por vendedor: cupons, usos, quem virou pagante pelo cupom e vendas marcadas.
  const thisMonth = monthKey(now);
  const results = (teamRes.data ?? [])
    .map((p) => {
      const mine = coupons.filter((c) => c.createdBy === p.id);
      const sold = (salesRes.data ?? []).filter((s) => s.sold_by === p.id);
      return {
        id: p.id,
        name: p.full_name?.trim() || "Sem nome",
        coupons: mine.length,
        uses: mine.reduce((n, c) => n + c.uses, 0),
        paying: mine.reduce((n, c) => n + c.paying, 0),
        soldMonth: sold.filter(
          (s) => s.sold_at && monthKey(s.sold_at) === thisMonth,
        ).length,
        soldTotal: sold.length,
        discounts: discounts.filter(
          (d) => d.requestedBy === p.id && d.status === "aplicado",
        ).length,
      };
    })
    .filter((r) => r.coupons || r.soldTotal || r.discounts)
    .sort((a, b) => b.soldMonth - a.soldMonth || b.soldTotal - a.soldTotal);

  const appUrl = (
    process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://lumenzia.com.br"
  ).replace(/\/+$/, "");

  return (
    <div className="grid gap-6">
      {isOwner &&
        (pendingCoupons.length > 0 || pendingDiscounts.length > 0) && (
          <PanelCard
            title="Esperando sua aprovação"
            description="Pedidos acima da margem de quem pediu. Aprovar já aplica: o cupom passa a valer e o desconto vai para o Mercado Pago."
          >
            <div className="grid gap-6">
              {pendingCoupons.length > 0 && (
                <CouponList
                  coupons={pendingCoupons}
                  me={user.id}
                  isOwner
                  appUrl={appUrl}
                  plans={plans}
                />
              )}
              {pendingDiscounts.length > 0 && (
                <DiscountList discounts={pendingDiscounts} isOwner />
              )}
            </div>
          </PanelCard>
        )}

      <PanelCard
        title="Criar cupom"
        description="Cada cupom tem um link pronto para mandar: a clínica cria a conta com o cupom já aplicado. Quem cria o cupom fica como responsável e, quando a clínica paga, como quem vendeu."
      >
        <CouponForm plans={plans} limits={limits} />
      </PanelCard>

      <PanelCard title="Cupons">
        <CouponList
          coupons={isOwner ? otherCoupons : coupons}
          me={user.id}
          isOwner={isOwner}
          appUrl={appUrl}
          plans={plans}
        />
      </PanelCard>

      <PanelCard
        title="Descontos e dias liberados"
        description={`Pedidos feitos pela aba Vendas nos últimos 60 dias. ${limitsText(limits)}`}
      >
        <DiscountList
          discounts={isOwner ? otherDiscounts : discounts}
          isOwner={isOwner}
        />
      </PanelCard>

      <PanelCard
        title="Resultado por vendedor"
        description="Vendas marcadas na aba Vendas (o cupom marca sozinho quando a clínica paga), cupons criados e quantas clínicas que usaram o cupom estão pagando."
      >
        {results.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Ainda sem vendas ou cupons.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="py-2 pr-4 font-medium">Pessoa</th>
                  <th className="py-2 pr-4 text-right font-medium">
                    Vendas no mês
                  </th>
                  <th className="py-2 pr-4 text-right font-medium">
                    Vendas no total
                  </th>
                  <th className="py-2 pr-4 text-right font-medium">Cupons</th>
                  <th className="py-2 pr-4 text-right font-medium">
                    Usos dos cupons
                  </th>
                  <th className="py-2 pr-4 text-right font-medium">
                    Pagantes pelo cupom
                  </th>
                  <th className="py-2 text-right font-medium">
                    Descontos aplicados
                  </th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {results.map((r) => (
                  <tr key={r.id} className="border-b last:border-0">
                    <td className="py-2 pr-4">{r.name}</td>
                    <td className="py-2 pr-4 text-right">{r.soldMonth}</td>
                    <td className="py-2 pr-4 text-right">{r.soldTotal}</td>
                    <td className="py-2 pr-4 text-right">{r.coupons}</td>
                    <td className="py-2 pr-4 text-right">{r.uses}</td>
                    <td className="py-2 pr-4 text-right">{r.paying}</td>
                    <td className="py-2 text-right">{r.discounts}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </PanelCard>
    </div>
  );
}
