"use client";

import { useState, useTransition } from "react";
import { CalendarClock, Loader2, Megaphone, X } from "lucide-react";
import { toast } from "sonner";

import {
  cancelPriceChange,
  schedulePriceChange,
} from "@/app/(admin)/admin/planos/actions";
import { FieldError } from "@/components/painel/form-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatPrice } from "@/lib/format";
import { parseReais } from "@/lib/money";

export type PriceChangePlan = {
  id: number;
  name: string;
  priceCents: number;
  /** Assinaturas pagas com renovação ativa que recebem o aviso. */
  subscribers: number;
  scheduled: {
    id: string;
    newPriceCents: number;
    effectiveOn: string;
    /** Quantas já receberam o aviso por e-mail. */
    noticed: number;
  } | null;
  /** Primeira data possível para aumento e para redução (AAAA-MM-DD). */
  earliestUp: string;
  earliestDown: string;
};

const day = (ymd: string) => ymd.split("-").reverse().join("/");

/** Reajuste geral de cada plano: agendar, ver quem foi avisado e cancelar. */
export function PriceChanges({ plans }: { plans: PriceChangePlan[] }) {
  return (
    <div className="grid gap-4">
      {plans.map((p) => (
        <PlanChange key={p.id} plan={p} />
      ))}
    </div>
  );
}

function PlanChange({ plan }: { plan: PriceChangePlan }) {
  const [price, setPrice] = useState("");
  const [date, setDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const cents = parseReais(price);
  const up = cents != null && cents > plan.priceCents;
  const min = up ? plan.earliestUp : plan.earliestDown;

  if (plan.scheduled) {
    const s = plan.scheduled;
    return (
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
        <div className="space-y-1">
          <p className="flex items-center gap-2 font-medium">
            <CalendarClock className="size-4 text-primary" />
            {plan.name}: {formatPrice(plan.priceCents)} →{" "}
            {formatPrice(s.newPriceCents)} a partir de {day(s.effectiveOn)}
          </p>
          <p className="text-sm text-muted-foreground">
            {s.noticed} de {plan.subscribers}{" "}
            {plan.subscribers === 1
              ? "assinatura avisada"
              : "assinaturas avisadas"}{" "}
            por e-mail. Lembrete 7 dias antes; na data, o valor muda no Mercado
            Pago para a próxima cobrança de cada uma.
          </p>
        </div>
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const r = await cancelPriceChange(s.id);
              if (!r.ok) toast.error(r.error);
              else toast.success(r.message ?? "Reajuste cancelado.");
            })
          }
        >
          {pending ? <Loader2 className="animate-spin" /> : <X />}
          Cancelar reajuste
        </Button>
      </div>
    );
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (cents == null)
      return setError("Escreva o preço em reais, por exemplo 217 ou 9,90.");
    if (!date) return setError("Escolha a data.");
    startTransition(async () => {
      const r = await schedulePriceChange({
        planId: plan.id,
        newPriceCents: cents,
        effectiveOn: date,
      });
      if (!r.ok) return setError(r.error);
      toast.success(r.message ?? "Reajuste agendado.");
      setPrice("");
      setDate("");
    });
  };

  return (
    <form
      onSubmit={submit}
      noValidate
      className="grid gap-3 rounded-xl border p-4 sm:grid-cols-[1fr_10rem_11rem_auto] sm:items-end"
    >
      <div>
        <p className="font-medium">{plan.name}</p>
        <p className="text-sm text-muted-foreground">
          Hoje: {formatPrice(plan.priceCents)}/mês · {plan.subscribers}{" "}
          {plan.subscribers === 1 ? "assinatura ativa" : "assinaturas ativas"}
        </p>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`reajuste-${plan.id}`}>Novo preço (R$)</Label>
        <Input
          id={`reajuste-${plan.id}`}
          inputMode="decimal"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`reajuste-data-${plan.id}`}>Vale a partir de</Label>
        <Input
          id={`reajuste-data-${plan.id}`}
          type="date"
          min={min}
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
      </div>
      <Button type="submit" disabled={pending || !price || !date}>
        {pending ? <Loader2 className="animate-spin" /> : <Megaphone />}
        Agendar e avisar
      </Button>
      <p className="text-xs text-muted-foreground sm:col-span-4">
        {cents != null && cents !== plan.priceCents
          ? up
            ? `Aumento: precisa de 30 dias de aviso, a partir de ${day(plan.earliestUp)}.`
            : `Redução: pode valer a partir de ${day(plan.earliestDown)}.`
          : "Aumento precisa de 30 dias de aviso; redução pode valer a partir de amanhã."}
      </p>
      <div className="empty:hidden sm:col-span-4">
        <FieldError message={error ?? undefined} />
      </div>
    </form>
  );
}
