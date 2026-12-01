"use client";

import { useState, useTransition } from "react";
import { Check, FlaskConical, Loader2, Lock } from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";

import { WhatsappFeesNote } from "@/components/site/whatsapp-fees";
import { Button } from "@/components/ui/button";
import type { Plan } from "@/lib/data/plans";
import { discountedPrice, discountLabel } from "@/lib/billing/price";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";

import { startCheckout } from "./actions";
import { CardCheckout } from "./card-checkout";

export function PlanPicker({
  plans,
  initialCode,
  testMode,
  disabledReason,
  cardPublicKey,
  payerEmail,
  discount = null,
}: {
  plans: Plan[];
  initialCode: string | null;
  testMode: boolean;
  disabledReason: string | null;
  /** Com a Public Key do Mercado Pago, o cartão é digitado aqui, sem conta no Mercado Pago. */
  cardPublicKey: string | null;
  payerEmail: string;
  /** Cupom de desconto aplicado: o preço com desconto aparece nos planos em que vale. */
  discount?: {
    percent: number;
    months: number | null;
    planCodes: string[] | null;
  } | null;
}) {
  const percentFor = (code: string) =>
    discount && (!discount.planCodes || discount.planCodes.includes(code))
      ? discount.percent
      : null;
  const priceOf = (p: Plan) =>
    discountedPrice(p.priceCents, percentFor(p.code));
  const [selected, setSelected] = useState(
    plans.find((p) => p.code === initialCode)?.code ??
      plans.find((p) => p.highlight)?.code ??
      plans[0]?.code,
  );
  const [pending, startTransition] = useTransition();
  const [cardOpen, setCardOpen] = useState(false);
  const plan = plans.find((p) => p.code === selected);
  const planPrice = plan ? priceOf(plan) : 0;
  // Cupom de 100%: grátis pelos meses do cupom (o cartão fica cadastrado para depois) ou para
  // sempre, sem cartão.
  const free = Boolean(plan && plan.priceCents > 0 && planPrice === 0);
  const freeMonths = free ? (discount?.months ?? null) : null;

  const checkout = () => {
    if (!plan) return;
    if (cardPublicKey && !testMode && !(free && !freeMonths)) {
      setCardOpen(true);
      return;
    }
    startTransition(async () => {
      const result = await startCheckout(plan.code);
      if (result && !result.ok) toast.error(result.error);
    });
  };

  return (
    <section className="space-y-6">
      <div
        role="radiogroup"
        aria-label="Planos"
        className="grid gap-4 md:grid-cols-3"
      >
        {plans.map((p) => {
          const isSelected = p.code === selected;
          return (
            <button
              key={p.code}
              type="button"
              role="radio"
              aria-checked={isSelected}
              aria-label={`${p.name}, ${formatPrice(priceOf(p))} por mês, até ${p.messageQuota.toLocaleString("pt-BR")} mensagens`}
              onClick={() => setSelected(p.code)}
              className={cn(
                "relative flex flex-col rounded-2xl border bg-card p-6 text-left shadow-sm transition-all duration-300 outline-none hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-[3px] focus-visible:ring-ring/50",
                isSelected && "border-transparent",
              )}
            >
              {isSelected && (
                <motion.span
                  layoutId="plan-selected"
                  aria-hidden
                  className="absolute inset-0 rounded-2xl border-2 border-primary shadow-lg shadow-primary/15"
                  transition={{ type: "spring", stiffness: 380, damping: 30 }}
                />
              )}
              <span className="flex items-center justify-between">
                <span className="font-display text-lg font-semibold">
                  {p.name}
                </span>
                <span
                  className={cn(
                    "flex size-5 items-center justify-center rounded-full border transition-colors",
                    isSelected && "border-primary bg-primary text-white",
                  )}
                >
                  {isSelected && <Check className="size-3.5" />}
                </span>
              </span>
              {p.highlight && (
                <span className="mt-2 w-fit rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
                  Mais escolhido
                </span>
              )}
              <span className="mt-4 flex items-baseline gap-1">
                {priceOf(p) !== p.priceCents && (
                  <span className="text-sm text-muted-foreground line-through">
                    {formatPrice(p.priceCents)}
                  </span>
                )}
                <span className="font-display text-3xl font-semibold tracking-tight">
                  {formatPrice(priceOf(p))}
                </span>
                <span className="text-sm text-muted-foreground">/mês</span>
              </span>
              {percentFor(p.code) && (
                <span className="mt-1 text-xs font-medium text-primary">
                  Cupom: {discountLabel(percentFor(p.code)!, discount!.months)}
                </span>
              )}
              <span className="mt-1 text-sm text-muted-foreground">
                Até {p.messageQuota.toLocaleString("pt-BR")} mensagens da IA por
                mês
              </span>
              <ul className="mt-5 space-y-2 text-sm">
                {p.features.slice(1, 4).map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-primary" />
                    {f}
                  </li>
                ))}
              </ul>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col items-center gap-3 rounded-2xl border bg-card/60 p-6 text-center backdrop-blur sm:flex-row sm:justify-between sm:text-left">
        <div className="text-sm text-muted-foreground">
          {testMode ? (
            <span className="flex items-center gap-2">
              <FlaskConical className="size-4 text-glow" />
              Modo de teste: nenhum valor será cobrado.
            </span>
          ) : (
            <span className="flex items-center gap-2">
              <Lock className="size-4 text-primary" />
              {free
                ? freeMonths
                  ? "Nada é cobrado agora. Cadastre o cartão: a primeira cobrança só sai quando os meses grátis do cupom terminarem."
                  : "Com este cupom, o plano sai de graça enquanto você assinar."
                : cardPublicKey
                  ? "Pague com cartão de crédito, sem precisar de conta no Mercado Pago. Renovação mensal, cancele quando quiser."
                  : "Pagamento seguro pelo Mercado Pago. Renovação mensal, cancele quando quiser."}
            </span>
          )}
          {disabledReason && (
            <span className="mt-1 block text-destructive">
              {disabledReason}
            </span>
          )}
        </div>
        <Button
          size="lg"
          onClick={checkout}
          disabled={pending || !plan || Boolean(disabledReason)}
          className="w-full sm:w-auto"
        >
          {pending && <Loader2 className="animate-spin" />}
          {!plan
            ? "Escolha um plano"
            : free
              ? freeMonths
                ? `Ativar ${plan.name}: ${freeMonths} ${freeMonths === 1 ? "mês grátis" : "meses grátis"}`
                : `Ativar ${plan.name} grátis`
              : `Assinar ${plan.name} por ${formatPrice(planPrice)}/mês`}
        </Button>
      </div>
      <WhatsappFeesNote />
      {cardPublicKey && plan && (
        <CardCheckout
          open={cardOpen}
          onOpenChange={setCardOpen}
          publicKey={cardPublicKey}
          plan={free ? plan : { ...plan, priceCents: planPrice }}
          payerEmail={payerEmail}
          freeMonths={freeMonths}
        />
      )}
    </section>
  );
}
