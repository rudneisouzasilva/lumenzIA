import "server-only";

import { revalidateTag } from "next/cache";

import { getPaymentMode } from "@/lib/billing/config";
import { updatePreapprovalAmount } from "@/lib/billing/mercadopago";
import { discountedPrice, reminderDue } from "@/lib/billing/price";
import { PLANS_CACHE_TAG } from "@/lib/data/plans";
import { formatPrice } from "@/lib/format";
import { deadline } from "@/lib/jobs/cron";
import { emailConfigured, sendEmail } from "@/lib/notifications/email";
import { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;
type Stage = "aviso" | "lembrete" | "aplicado" | "cancelado";

const dayLabel = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "long",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(iso));

function mercadoPagoOn() {
  try {
    return getPaymentMode() === "mercadopago";
  } catch {
    return false;
  }
}

/**
 * Assinaturas pagas com renovação ativa cuja próxima cobrança é deste plano (o plano agendado,
 * se a clínica marcou uma troca, senão o atual).
 */
async function affectedSubscriptions(admin: Admin, planId: number) {
  const { data } = await admin
    .from("subscriptions")
    .select(
      "id, clinic_id, plan_id, next_plan_id, mp_preapproval_id, discount_percent",
    )
    .eq("is_grant", false)
    .eq("status", "authorized")
    .or(`plan_id.eq.${planId},next_plan_id.eq.${planId}`)
    .throwOnError();
  return (data ?? []).filter((s) => (s.next_plan_id ?? s.plan_id) === planId);
}

async function doneFor(admin: Admin, changeId: string, stage: Stage) {
  const { data } = await admin
    .from("price_change_notices")
    .select("subscription_id, done_at")
    .eq("price_change_id", changeId)
    .eq("stage", stage)
    .throwOnError();
  return new Map((data ?? []).map((d) => [d.subscription_id, d.done_at]));
}

async function markDone(
  admin: Admin,
  changeId: string,
  subscriptionId: string,
  stage: Stage,
) {
  await admin
    .from("price_change_notices")
    .upsert(
      { price_change_id: changeId, subscription_id: subscriptionId, stage },
      { ignoreDuplicates: true },
    )
    .throwOnError();
}

/** E-mail da dona e nome da clínica. */
async function ownerOf(admin: Admin, clinicId: string) {
  const [{ data: clinic }, { data: owner }] = await Promise.all([
    admin.from("clinics").select("name").eq("id", clinicId).maybeSingle(),
    admin
      .from("clinic_members")
      .select("user_id")
      .eq("clinic_id", clinicId)
      .eq("role", "owner")
      .order("created_at")
      .limit(1)
      .maybeSingle(),
  ]);
  if (!clinic || !owner) return null;
  const { data: user } = await admin.auth.admin.getUserById(owner.user_id);
  const email = user?.user?.email;
  if (!email) return null;
  const firstName =
    String(user.user?.user_metadata?.full_name ?? "")
      .trim()
      .split(/\s+/)[0] || "";
  return { email, clinicName: clinic.name, firstName };
}

type Change = {
  id: string;
  planName: string;
  oldCents: number;
  newCents: number;
  effectiveAt: string;
};

/** Texto do e-mail de cada etapa. Exportado para os testes. */
export function priceChangeEmail(
  stage: Exclude<Stage, "aplicado">,
  c: Change,
  who: { clinicName: string; firstName: string },
  discountPercent: number | null,
) {
  const hello = who.firstName ? `Olá, ${who.firstName}!` : "Olá!";
  const when = dayLabel(c.effectiveAt);
  const up = c.newCents > c.oldCents;
  const newPrice = formatPrice(c.newCents);
  const discount = discountPercent
    ? `\n\nSeu desconto de ${discountPercent}% continua valendo sobre o novo preço enquanto durar: a cobrança fica em ${formatPrice(discountedPrice(c.newCents, discountPercent))}.`
    : "";
  const footer =
    "\n\nO período que você já pagou não muda: o novo valor só aparece na primeira cobrança a partir dessa data. Se quiser trocar de plano ou cancelar a renovação, é só entrar em Assinatura, no painel.\n\nQualquer dúvida, responda este e-mail.\n\nEquipe LumenzIA";

  if (stage === "cancelado")
    return {
      subject: `O preço do plano ${c.planName} não vai mudar`,
      text: `${hello}\n\nAvisamos antes que o plano ${c.planName} da ${who.clinicName} mudaria de preço em ${when}. Essa mudança foi cancelada: o valor continua ${formatPrice(c.oldCents)} por mês.\n\nEquipe LumenzIA`,
    };
  if (stage === "lembrete")
    return {
      subject: `Lembrete: o plano ${c.planName} passa a ${newPrice} em ${when}`,
      text: `${hello}\n\nComo avisamos, a partir de ${when} o plano ${c.planName} da ${who.clinicName} passa de ${formatPrice(c.oldCents)} para ${newPrice} por mês.${discount}${footer}`,
    };
  return {
    subject: up
      ? `Aviso: o plano ${c.planName} vai mudar de preço em ${when}`
      : `Boa notícia: o plano ${c.planName} vai ficar mais barato`,
    text: `${hello}\n\n${
      up
        ? `Queremos avisar com antecedência: a partir de ${when}, o plano ${c.planName} da ${who.clinicName} passa de ${formatPrice(c.oldCents)} para ${newPrice} por mês.`
        : `A partir de ${when}, o plano ${c.planName} da ${who.clinicName} passa de ${formatPrice(c.oldCents)} para ${newPrice} por mês. Você não precisa fazer nada.`
    }${discount}${footer}`,
  };
}

/**
 * Tarefa diária do reajuste: manda o aviso para quem assina, o lembrete 7 dias antes e, na data,
 * troca o preço do plano e o valor de cada assinatura no Mercado Pago. Também avisa quando um
 * reajuste é cancelado. Cada passo é marcado por assinatura: repetir não manda nada duas vezes.
 */
export async function runPriceChanges(budgetMs: number) {
  const admin = createAdminClient();
  const hasTime = deadline(budgetMs);
  const canEmail = emailConfigured();
  const now = Date.now();
  const result = {
    avisos: 0,
    lembretes: 0,
    aplicados: 0,
    cancelados: 0,
    erros: 0,
  };

  const { data: changes } = await admin
    .from("price_changes")
    .select(
      "id, plan_id, old_price_cents, new_price_cents, effective_at, status, cancelled_at",
    )
    .or(
      `status.eq.agendado,and(status.eq.cancelado,cancelled_at.gt.${new Date(now - 14 * 86_400_000).toISOString()})`,
    )
    .throwOnError();

  const { data: plans } = await admin
    .from("plans")
    .select("id, name")
    .throwOnError();
  const planName = new Map((plans ?? []).map((p) => [p.id, p.name]));

  for (const row of changes ?? []) {
    if (!hasTime()) break;
    const c: Change = {
      id: row.id,
      planName: planName.get(row.plan_id) ?? "da LumenzIA",
      oldCents: row.old_price_cents,
      newCents: row.new_price_cents,
      effectiveAt: row.effective_at,
    };
    const subs = await affectedSubscriptions(admin, row.plan_id);
    const noticed = await doneFor(admin, c.id, "aviso");

    const email = async (
      stage: Exclude<Stage, "aplicado">,
      sub: (typeof subs)[number],
    ) => {
      const who = await ownerOf(admin, sub.clinic_id);
      if (who) {
        const msg = priceChangeEmail(stage, c, who, sub.discount_percent);
        await sendEmail({ to: who.email, ...msg });
      }
      await markDone(admin, c.id, sub.id, stage);
    };

    // Cancelado: avisa só quem tinha recebido o aviso.
    if (row.status === "cancelado") {
      if (!canEmail) continue;
      const done = await doneFor(admin, c.id, "cancelado");
      for (const sub of subs) {
        if (!hasTime()) break;
        if (!noticed.has(sub.id) || done.has(sub.id)) continue;
        try {
          await email("cancelado", sub);
          result.cancelados++;
        } catch (e) {
          result.erros++;
          console.error("[reajuste] cancelado", sub.id, (e as Error).message);
        }
      }
      continue;
    }

    const effective = Date.parse(c.effectiveAt) <= now;

    // Aviso (também para quem assinou depois do agendamento) e lembrete.
    if (canEmail && !effective) {
      const reminded = await doneFor(admin, c.id, "lembrete");
      for (const sub of subs) {
        if (!hasTime()) break;
        try {
          const noticeAt = noticed.get(sub.id);
          if (!noticeAt) {
            await email("aviso", sub);
            result.avisos++;
          } else if (
            !reminded.has(sub.id) &&
            reminderDue(c.effectiveAt, noticeAt, now)
          ) {
            await email("lembrete", sub);
            result.lembretes++;
          }
        } catch (e) {
          result.erros++;
          console.error("[reajuste] e-mail", sub.id, (e as Error).message);
        }
      }
    }
    if (!effective) continue;

    // Na data: o plano passa a custar o novo valor (site, cadastro e trocas de plano)...
    await admin
      .from("plans")
      .update({ price_cents: c.newCents })
      .eq("id", row.plan_id)
      .throwOnError();
    revalidateTag(PLANS_CACHE_TAG, "max");

    // ...e cada assinatura passa a ser cobrada por ele (com o desconto, se ainda tiver).
    const applied = await doneFor(admin, c.id, "aplicado");
    const mp = mercadoPagoOn();
    let pending = 0;
    for (const sub of subs) {
      if (applied.has(sub.id)) continue;
      if (!hasTime()) {
        pending++;
        continue;
      }
      try {
        if (mp && sub.mp_preapproval_id)
          await updatePreapprovalAmount(
            sub.mp_preapproval_id,
            discountedPrice(c.newCents, sub.discount_percent),
            c.planName,
          );
        await markDone(admin, c.id, sub.id, "aplicado");
        result.aplicados++;
      } catch (e) {
        pending++;
        result.erros++;
        console.error("[reajuste] Mercado Pago", sub.id, (e as Error).message);
      }
    }
    if (pending === 0)
      await admin
        .from("price_changes")
        .update({ status: "aplicado", applied_at: new Date().toISOString() })
        .eq("id", c.id)
        .eq("status", "agendado")
        .throwOnError();
  }

  if (result.erros > 0)
    throw new Error(
      `reajuste com ${result.erros} erro(s); a próxima rodada tenta de novo. ${JSON.stringify(result)}`,
    );
  return result;
}
