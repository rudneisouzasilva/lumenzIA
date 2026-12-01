import { Suspense } from "react";
import type { Metadata } from "next";
import { Tags } from "lucide-react";

import { PlansEditor } from "@/components/admin/plans-editor";
import {
  PriceChanges,
  type PriceChangePlan,
} from "@/components/admin/price-changes";
import { PageHeader, PanelCard, PanelSkeleton } from "@/components/painel/page";
import { getAdminContext } from "@/lib/admin/context";
import { INTERNAL_PLAN_CODE } from "@/lib/admin/sales";
import { earliestEffectiveDate } from "@/lib/billing/price";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Planos" };

export default function PlansPage() {
  return (
    <>
      <PageHeader
        icon={Tags}
        title="Planos"
        description="Preço mensal e cota de mensagens da IA de cada plano. Para mudar o preço de quem já assina, agende um reajuste: a LumenzIA avisa por e-mail e no painel e muda a cobrança na data."
      />
      <Suspense fallback={<PanelSkeleton />}>
        <Plans />
      </Suspense>
    </>
  );
}

/** Fora do componente: o horário de agora não é parte da renderização. */
const currentTime = () => Date.now();

async function Plans() {
  const { supabase } = await getAdminContext("planos");
  const { data, error } = await supabase
    .from("plans")
    .select("id, name, price_cents, message_quota, active")
    // O plano da clínica interna da LumenzIA não é vendido.
    .neq("code", INTERNAL_PLAN_CODE)
    .order("sort_order");
  if (error) throw new Error(error.message);

  // Assinaturas e avisos ficam fora do alcance do navegador: lidos com a chave do servidor,
  // depois de conferir a aba Planos.
  const admin = createAdminClient();
  const [subsRes, changesRes] = await Promise.all([
    admin
      .from("subscriptions")
      .select("plan_id, next_plan_id")
      .eq("is_grant", false)
      .eq("status", "authorized"),
    admin
      .from("price_changes")
      .select("id, plan_id, new_price_cents, effective_at")
      .eq("status", "agendado"),
  ]);
  if (subsRes.error) throw new Error(subsRes.error.message);
  if (changesRes.error) throw new Error(changesRes.error.message);
  const changeIds = (changesRes.data ?? []).map((c) => c.id);
  const noticesRes = changeIds.length
    ? await admin
        .from("price_change_notices")
        .select("price_change_id")
        .eq("stage", "aviso")
        .in("price_change_id", changeIds)
    : { data: [], error: null };
  if (noticesRes.error) throw new Error(noticesRes.error.message);

  const now = currentTime();
  const brDay = (iso: string) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
    }).format(new Date(iso));
  const plans = data ?? [];
  const changePlans: PriceChangePlan[] = plans.map((p) => {
    const c = changesRes.data?.find((x) => x.plan_id === p.id);
    return {
      id: p.id,
      name: p.name,
      priceCents: p.price_cents,
      subscribers: (subsRes.data ?? []).filter(
        (s) => (s.next_plan_id ?? s.plan_id) === p.id,
      ).length,
      scheduled: c
        ? {
            id: c.id,
            newPriceCents: c.new_price_cents,
            effectiveOn: brDay(c.effective_at),
            noticed: (noticesRes.data ?? []).filter(
              (n) => n.price_change_id === c.id,
            ).length,
          }
        : null,
      earliestUp: earliestEffectiveDate(p.price_cents, p.price_cents + 1, now),
      earliestDown: earliestEffectiveDate(
        p.price_cents,
        p.price_cents - 1,
        now,
      ),
    };
  });

  return (
    <div className="grid gap-6">
      <PanelCard
        title="Reajuste para todos"
        description="Muda o preço de quem já assina e das novas assinaturas a partir de uma data. Cada dona recebe um e-mail na hora, um lembrete 7 dias antes e vê um aviso no painel. O período já pago não muda: o novo valor sai na próxima cobrança. Descontos em andamento continuam sobre o preço novo."
      >
        <PriceChanges plans={changePlans} />
      </PanelCard>
      <PanelCard
        title="Preço só para novas assinaturas e cota"
        description="Vale na hora, só para as próximas assinaturas: quem já assinou continua pagando o valor que autorizou no Mercado Pago. A cota de mensagens vale para todos."
      >
        <PlansEditor
          plans={plans.map((p) => ({
            id: p.id,
            name: p.name,
            priceCents: p.price_cents,
            quota: p.message_quota,
            active: p.active,
          }))}
        />
      </PanelCard>
    </div>
  );
}
