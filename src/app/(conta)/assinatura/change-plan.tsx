"use client";

import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Check, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { Plan } from "@/lib/data/plans";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";

import { changePlan } from "./actions";

/**
 * Troca de plano de quem já paga: plano maior vale na hora, menor vale na renovação. Mostra antes
 * de confirmar o que acontece com a cota e com a próxima cobrança.
 */
export function ChangePlan({
  plans,
  currentCode,
  nextCode,
  renewal,
  upgradedThisCycle,
}: {
  plans: Plan[];
  currentCode: string;
  /** Plano menor já marcado para a renovação. */
  nextCode: string | null;
  renewal: string;
  upgradedThisCycle: boolean;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const current = plans.find((p) => p.code === currentCode);
  const target = plans.find((p) => p.code === selected);
  const next = plans.find((p) => p.code === nextCode);

  const isUpgrade = (p: Plan) =>
    !current ||
    p.priceCents > current.priceCents ||
    (p.priceCents === current.priceCents &&
      p.messageQuota > current.messageQuota);

  const explain = (p: Plan) => {
    if (p.code === currentCode)
      return `Desmarca a troca agendada: você continua no ${p.name}.`;
    if (isUpgrade(p))
      return `Vale agora: a cota passa para ${p.messageQuota.toLocaleString("pt-BR")} respostas neste ciclo. A cobrança de ${formatPrice(p.priceCents)} começa em ${renewal}.`;
    if (upgradedThisCycle)
      return `Você subiu de plano neste ciclo. Dá para descer depois de ${renewal}.`;
    return `Começa em ${renewal}. Até lá você continua no ${current?.name ?? "plano atual"}, e a próxima cobrança já sai por ${formatPrice(p.priceCents)}.`;
  };

  const confirm = () => {
    if (!target) return;
    startTransition(async () => {
      const result = await changePlan(target.code);
      if (!result.ok) toast.error(result.error);
      else {
        toast.success(result.message);
        setSelected(null);
        router.refresh();
      }
    });
  };

  return (
    <section
      id="trocar-plano"
      className="scroll-mt-24 space-y-4 rounded-2xl border bg-card p-6 shadow-sm"
    >
      <div>
        <h2 className="font-display text-xl font-semibold">Trocar de plano</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Subir de plano vale na hora. Descer vale a partir da renovação, em{" "}
          {renewal}.
        </p>
        {next && (
          <p className="mt-2 text-sm font-medium text-primary">
            Agendado: o {next.name} começa em {renewal}.
          </p>
        )}
      </div>

      <div
        role="radiogroup"
        aria-label="Planos"
        className="grid gap-3 md:grid-cols-3"
      >
        {plans.map((p) => {
          const isCurrent = p.code === currentCode;
          const disabled = isCurrent && !nextCode;
          const up = isUpgrade(p);
          return (
            <button
              key={p.code}
              type="button"
              role="radio"
              aria-checked={selected === p.code}
              disabled={disabled}
              onClick={() => setSelected(p.code)}
              className={cn(
                "flex flex-col rounded-xl border p-4 text-left text-sm transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                selected === p.code
                  ? "border-primary bg-primary/5"
                  : "hover:border-primary/40",
                disabled && "cursor-default opacity-70 hover:border-border",
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="font-medium">{p.name}</span>
                {isCurrent ? (
                  <span className="flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs">
                    <Check className="size-3" /> Seu plano
                  </span>
                ) : up ? (
                  <ArrowUp className="size-4 text-primary" />
                ) : (
                  <ArrowDown className="size-4 text-muted-foreground" />
                )}
              </span>
              <span className="mt-2 font-display text-lg font-semibold">
                {formatPrice(p.priceCents)}
                <span className="text-sm font-normal text-muted-foreground">
                  /mês
                </span>
              </span>
              <span className="text-muted-foreground">
                {p.messageQuota.toLocaleString("pt-BR")} respostas da IA
              </span>
            </button>
          );
        })}
      </div>

      {target && (
        <div className="flex flex-col gap-3 rounded-xl bg-muted/50 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p>{explain(target)}</p>
          <Button
            onClick={confirm}
            disabled={
              pending ||
              (!isUpgrade(target) &&
                target.code !== currentCode &&
                upgradedThisCycle)
            }
            className="shrink-0"
          >
            {pending && <Loader2 className="animate-spin" />}
            {target.code === currentCode
              ? "Continuar no plano atual"
              : `Mudar para o ${target.name}`}
          </Button>
        </div>
      )}
    </section>
  );
}
