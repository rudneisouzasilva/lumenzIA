import Link from "next/link";
import { Megaphone } from "lucide-react";

import { discountedPrice } from "@/lib/billing/price";
import { formatPrice } from "@/lib/format";
import { getPanelContext } from "@/lib/painel/context";

const dayLabel = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    day: "numeric",
    month: "long",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(iso));

/**
 * Reajuste agendado do plano da clínica (o plano da próxima cobrança): aparece no painel do dia
 * do aviso até a data, como prometem os Termos de Uso. Só para assinatura paga com renovação.
 */
export async function PriceChangeNotice() {
  const { supabase, clinic, subscription } = await getPanelContext();
  if (subscription.is_grant || subscription.status !== "authorized")
    return null;
  const planId = subscription.next_plan_id ?? subscription.plan_id;
  const { data: change } = await supabase
    .from("price_changes")
    .select("old_price_cents, new_price_cents, effective_at")
    .eq("plan_id", planId)
    .eq("status", "agendado")
    .maybeSingle();
  if (!change) return null;
  const owner = clinic.role === "owner";
  const up = change.new_price_cents > change.old_price_cents;
  const charged = discountedPrice(
    change.new_price_cents,
    subscription.discount_percent,
  );
  return (
    <div
      role="status"
      className="mb-6 flex flex-wrap items-start gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-4 text-sm"
    >
      <Megaphone className="mt-0.5 size-5 shrink-0 text-primary" />
      <div>
        <p className="font-medium">
          {up ? "Novo preço" : "Preço menor"} a partir de{" "}
          {dayLabel(change.effective_at)}: {formatPrice(change.old_price_cents)}{" "}
          → {formatPrice(change.new_price_cents)} por mês
        </p>
        <p className="mt-0.5 text-muted-foreground">
          O período já pago não muda; o novo valor sai na primeira cobrança a
          partir dessa data
          {subscription.discount_percent
            ? `, com o seu desconto de ${subscription.discount_percent}% (${formatPrice(charged)})`
            : ""}
          .{" "}
          {owner ? (
            <Link
              href="/assinatura"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Ver assinatura
            </Link>
          ) : (
            "A dona da conta recebeu o aviso por e-mail."
          )}
        </p>
      </div>
    </div>
  );
}
