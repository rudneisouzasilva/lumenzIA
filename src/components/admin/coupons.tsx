"use client";

import { useState, useTransition } from "react";
import {
  Check,
  Copy,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  TicketPercent,
  X,
} from "lucide-react";
import { toast } from "sonner";

import {
  createCoupon,
  decideDiscount,
  requestDiscount,
  retryDiscount,
  setCouponStatus,
} from "@/app/(admin)/admin/cupons/actions";
import { FieldError } from "@/components/painel/form-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  couponBenefit,
  limitsText,
  type CouponPlan,
  type CouponRow,
  type DiscountRow,
  type SellerLimits,
} from "@/lib/admin/coupons";
import { discountLabel } from "@/lib/billing/price";
import { cn } from "@/lib/utils";

const selectClass =
  "h-9 w-full rounded-md border bg-background px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

const date = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(iso));

const numOrNull = (s: string) => (s.trim() === "" ? null : Number(s));

export type { CouponPlan, CouponRow, DiscountRow, SellerLimits };

function Chips<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { id: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.id)}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            "rounded-full border px-3 py-1 text-sm transition-colors",
            value === o.id
              ? "border-primary bg-primary/10 text-primary"
              : "hover:bg-accent/50",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Criar cupom: acesso grátis por alguns dias ou desconto por alguns meses. */
export function CouponForm({
  plans,
  limits,
}: {
  plans: CouponPlan[];
  limits: SellerLimits;
}) {
  const [kind, setKind] = useState<"acesso" | "desconto">("desconto");
  const [code, setCode] = useState("");
  const [percent, setPercent] = useState("10");
  const [forever, setForever] = useState(false);
  const [months, setMonths] = useState("3");
  const [grantDays, setGrantDays] = useState("14");
  const [grantPlan, setGrantPlan] = useState(plans[0]?.code ?? "");
  const [planCodes, setPlanCodes] = useState<string[]>([]);
  const [expiresOn, setExpiresOn] = useState("");
  const [maxUses, setMaxUses] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const p = Number(percent);
  const m = Number(months);
  const d = Number(grantDays);
  const overLimit =
    !limits.unlimited &&
    (kind === "desconto"
      ? p > limits.maxPercent || forever || m > limits.maxMonths
      : d > limits.maxGrantDays);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await createCoupon({
        code,
        kind,
        percent: kind === "desconto" ? numOrNull(percent) : null,
        months: kind === "desconto" && !forever ? numOrNull(months) : null,
        grantDays: kind === "acesso" ? numOrNull(grantDays) : null,
        grantPlanCode: kind === "acesso" ? grantPlan : null,
        planCodes: kind === "desconto" && planCodes.length ? planCodes : null,
        expiresOn: expiresOn || null,
        maxUses: numOrNull(maxUses),
        note,
      });
      if (!result.ok) return setError(result.error);
      toast.success(result.message ?? "Cupom criado.");
      setCode("");
      setNote("");
    });
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-5">
      <div className="grid gap-2">
        <Label>O que o cupom dá</Label>
        <Chips
          label="Tipo de cupom"
          value={kind}
          onChange={setKind}
          options={[
            { id: "desconto", label: "Desconto na assinatura" },
            { id: "acesso", label: "Acesso grátis por alguns dias" },
          ]}
        />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="cupom-codigo">Código</Label>
          <Input
            id="cupom-codigo"
            value={code}
            onChange={(e) =>
              setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))
            }
            maxLength={30}
            placeholder="EX: CLINICA20"
            autoComplete="off"
          />
          <p className="text-sm text-muted-foreground">
            Letras, números ou hífen. A clínica digita na tela de assinatura ou
            entra pelo link.
          </p>
        </div>

        {kind === "desconto" ? (
          <div className="grid gap-2">
            <Label htmlFor="cupom-pct">Desconto e por quanto tempo</Label>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                id="cupom-pct"
                type="number"
                inputMode="numeric"
                min={1}
                max={100}
                value={percent}
                onChange={(e) => setPercent(e.target.value)}
                className="w-20"
                aria-label="Desconto em %"
              />
              <span className="text-sm">% por</span>
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                max={36}
                value={months}
                disabled={forever}
                onChange={(e) => setMonths(e.target.value)}
                className="w-20"
                aria-label="Meses"
              />
              <span className="text-sm">meses</span>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={forever}
                onChange={(e) => setForever(e.target.checked)}
                className="size-4 accent-[var(--primary)]"
              />
              Enquanto assinar (sem prazo)
            </label>
          </div>
        ) : (
          <div className="grid gap-2">
            <Label htmlFor="cupom-dias">Dias grátis e plano</Label>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                id="cupom-dias"
                type="number"
                inputMode="numeric"
                min={1}
                max={365}
                value={grantDays}
                onChange={(e) => setGrantDays(e.target.value)}
                className="w-20"
                aria-label="Dias"
              />
              <span className="text-sm">dias no plano</span>
              <select
                className={cn(selectClass, "w-auto")}
                value={grantPlan}
                onChange={(e) => setGrantPlan(e.target.value)}
                aria-label="Plano liberado"
              >
                {plans.map((pl) => (
                  <option key={pl.code} value={pl.code}>
                    {pl.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {kind === "desconto" && (
        <div className="grid gap-2">
          <Label>Vale para</Label>
          <div className="flex flex-wrap gap-3">
            {plans.map((pl) => (
              <label key={pl.code} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={planCodes.includes(pl.code)}
                  onChange={() =>
                    setPlanCodes((cur) =>
                      cur.includes(pl.code)
                        ? cur.filter((c) => c !== pl.code)
                        : [...cur, pl.code],
                    )
                  }
                  className="size-4 accent-[var(--primary)]"
                />
                {pl.name}
              </label>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">
            Nenhum marcado = vale para todos os planos.
          </p>
        </div>
      )}

      <div className="grid gap-5 sm:grid-cols-3">
        <div className="grid gap-2">
          <Label htmlFor="cupom-validade">Vale até (opcional)</Label>
          <Input
            id="cupom-validade"
            type="date"
            value={expiresOn}
            onChange={(e) => setExpiresOn(e.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="cupom-usos">Limite de usos (opcional)</Label>
          <Input
            id="cupom-usos"
            type="number"
            inputMode="numeric"
            min={1}
            value={maxUses}
            onChange={(e) => setMaxUses(e.target.value)}
            placeholder="Sem limite"
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="cupom-nota">Anotação (opcional)</Label>
          <Input
            id="cupom-nota"
            value={note}
            maxLength={500}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ex.: feira de estética"
          />
        </div>
      </div>

      <p className="text-sm text-muted-foreground">{limitsText(limits)}</p>
      <FieldError message={error ?? undefined} />
      <div className="flex justify-end">
        <Button type="submit" disabled={pending || code.length < 3}>
          {pending ? <Loader2 className="animate-spin" /> : <TicketPercent />}
          {overLimit ? "Pedir aprovação" : "Criar cupom"}
        </Button>
      </div>
    </form>
  );
}

const COUPON_STATUS: Record<
  CouponRow["status"],
  { label: string; cls: string }
> = {
  ativo: {
    label: "Ativo",
    cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  },
  pendente: {
    label: "Aguardando aprovação",
    cls: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
  pausado: { label: "Pausado", cls: "bg-muted text-muted-foreground" },
  recusado: {
    label: "Recusado",
    cls: "bg-destructive/10 text-destructive",
  },
};

/** Lista de cupons com link para copiar, usos e pausa. */
export function CouponList({
  coupons,
  me,
  isOwner,
  appUrl,
  plans,
}: {
  coupons: CouponRow[];
  me: string;
  isOwner: boolean;
  appUrl: string;
  plans: CouponPlan[];
}) {
  if (!coupons.length)
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        Nenhum cupom ainda.
      </p>
    );
  return (
    <ul className="divide-y">
      {coupons.map((c) => (
        <CouponItem
          key={c.id}
          c={c}
          canEdit={isOwner || c.createdBy === me}
          isOwner={isOwner}
          appUrl={appUrl}
          plans={plans}
        />
      ))}
    </ul>
  );
}

function CouponItem({
  c,
  canEdit,
  isOwner,
  appUrl,
  plans,
}: {
  c: CouponRow;
  canEdit: boolean;
  isOwner: boolean;
  appUrl: string;
  plans: CouponPlan[];
}) {
  const [pending, startTransition] = useTransition();
  const link = `${appUrl}/cadastro?cupom=${encodeURIComponent(c.code)}`;
  const expired = c.expired;
  const usedUp = c.maxUses != null && c.uses >= c.maxUses;
  const st = COUPON_STATUS[c.status];

  const set = (status: "ativo" | "pausado" | "recusado", done: string) =>
    startTransition(async () => {
      const r = await setCouponStatus({ id: c.id, status });
      if (!r.ok) toast.error(r.error);
      else toast.success(done);
    });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Link copiado.");
    } catch {
      toast.error("Não deu para copiar. Selecione o link e copie.");
    }
  };

  const planNames = c.planCodes
    ?.map((code) => plans.find((p) => p.code === code)?.name ?? code)
    .join(", ");

  return (
    <li className="flex flex-wrap items-start justify-between gap-3 py-4 first:pt-0 last:pb-0">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono font-medium">{c.code}</span>
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-xs font-medium",
              st.cls,
            )}
          >
            {st.label}
          </span>
          {c.status === "ativo" && (expired || usedUp) && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
              {expired ? "Venceu" : "Esgotado"}
            </span>
          )}
        </div>
        <p className="text-sm">
          {couponBenefit(c)}
          {planNames ? ` · só ${planNames}` : ""}
        </p>
        <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span>Criado por {c.createdByName}</span>
          <span className="tabular-nums">
            {c.uses}
            {c.maxUses ? ` de ${c.maxUses}` : ""}{" "}
            {c.uses === 1 ? "uso" : "usos"}
          </span>
          <span className="tabular-nums">
            {c.paying} {c.paying === 1 ? "pagante" : "pagantes"}
          </span>
          {c.expiresAt && <span>Vale até {date(c.expiresAt)}</span>}
        </p>
        {c.note && <p className="text-xs text-muted-foreground">{c.note}</p>}
        {c.status === "ativo" && (
          <p className="truncate text-xs text-muted-foreground" title={link}>
            {link}
          </p>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        {c.status === "ativo" && (
          <Button size="sm" variant="outline" onClick={copy}>
            <Copy />
            Copiar link
          </Button>
        )}
        {c.status === "pendente" && isOwner && (
          <>
            <Button
              size="sm"
              disabled={pending}
              onClick={() => set("ativo", `Cupom ${c.code} aprovado.`)}
            >
              <Check />
              Aprovar
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => set("recusado", `Cupom ${c.code} recusado.`)}
            >
              <X />
              Recusar
            </Button>
          </>
        )}
        {canEdit && c.status === "ativo" && (
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => set("pausado", `Cupom ${c.code} pausado.`)}
          >
            <Pause />
            Pausar
          </Button>
        )}
        {canEdit && c.status === "pausado" && (
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => set("ativo", `Cupom ${c.code} reativado.`)}
          >
            <Play />
            Reativar
          </Button>
        )}
      </div>
    </li>
  );
}

const DISCOUNT_STATUS: Record<
  DiscountRow["status"],
  { label: string; cls: string }
> = {
  pendente: {
    label: "Aguardando aprovação",
    cls: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
  aprovado: { label: "Aprovado", cls: "bg-primary/10 text-primary" },
  aplicado: {
    label: "Aplicado",
    cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  },
  recusado: { label: "Recusado", cls: "bg-muted text-muted-foreground" },
  erro: { label: "Erro ao aplicar", cls: "bg-destructive/10 text-destructive" },
};

/** Pedidos de desconto e de dias, com Aprovar/Recusar para o dono. */
export function DiscountList({
  discounts,
  isOwner,
}: {
  discounts: DiscountRow[];
  isOwner: boolean;
}) {
  if (!discounts.length)
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        Nenhum pedido ainda. Dê desconto ou dias pela aba Vendas, no botão
        “Desconto” de cada clínica.
      </p>
    );
  return (
    <ul className="divide-y">
      {discounts.map((d) => (
        <DiscountItem key={d.id} d={d} isOwner={isOwner} />
      ))}
    </ul>
  );
}

function DiscountItem({ d, isOwner }: { d: DiscountRow; isOwner: boolean }) {
  const [pending, startTransition] = useTransition();
  const st = DISCOUNT_STATUS[d.status];
  const run = (
    fn: () => Promise<{ ok: boolean; error?: string; message?: string }>,
  ) =>
    startTransition(async () => {
      const r = await fn();
      if (!r.ok) toast.error(r.error ?? "Não foi possível.");
      else toast.success(r.message ?? "Feito.");
    });

  return (
    <li className="flex flex-wrap items-start justify-between gap-3 py-4 first:pt-0 last:pb-0">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{d.clinicName}</span>
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-xs font-medium",
              st.cls,
            )}
          >
            {st.label}
          </span>
        </div>
        <p className="text-sm">
          {d.kind === "desconto"
            ? `Desconto de ${discountLabel(d.percent ?? 0, d.months)}`
            : `${d.days} dias de acesso sem cobrança`}
        </p>
        <p className="text-xs text-muted-foreground">
          Pedido por {d.requestedByName} em {date(d.createdAt)}
          {d.note ? ` · ${d.note}` : ""}
        </p>
        {d.status === "erro" && d.error && (
          <p className="text-xs text-destructive">{d.error}</p>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        {d.status === "pendente" && isOwner && (
          <>
            <Button
              size="sm"
              disabled={pending}
              onClick={() =>
                run(() => decideDiscount({ id: d.id, approve: true }))
              }
            >
              {pending ? <Loader2 className="animate-spin" /> : <Check />}
              Aprovar
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() =>
                run(() => decideDiscount({ id: d.id, approve: false }))
              }
            >
              <X />
              Recusar
            </Button>
          </>
        )}
        {d.status === "erro" && (
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => run(() => retryDiscount(d.id))}
          >
            {pending ? <Loader2 className="animate-spin" /> : <RotateCcw />}
            Tentar de novo
          </Button>
        )}
      </div>
    </li>
  );
}

/**
 * Na aba Vendas: desconto para quem já paga, ou mais dias grátis para quem ainda não paga. Dentro
 * da margem vale na hora; acima, vira pedido de aprovação.
 */
export function DiscountForm({
  clinicId,
  paying,
  limits,
  onDone,
}: {
  clinicId: string;
  /** Tem assinatura paga com renovação ativa: só dá para dar desconto. */
  paying: boolean;
  limits: SellerLimits;
  onDone: () => void;
}) {
  const kind = paying ? "desconto" : "dias";
  const [percent, setPercent] = useState(
    String(Math.min(10, limits.maxPercent) || 10),
  );
  const [months, setMonths] = useState(
    String(Math.min(3, limits.maxMonths) || 3),
  );
  const [forever, setForever] = useState(false);
  const [days, setDays] = useState(
    String(Math.min(7, limits.maxGrantDays) || 7),
  );
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const overLimit =
    !limits.unlimited &&
    (kind === "desconto"
      ? Number(percent) > limits.maxPercent ||
        forever ||
        Number(months) > limits.maxMonths
      : Number(days) > limits.maxGrantDays);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const r = await requestDiscount({
        clinicId,
        kind,
        percent: kind === "desconto" ? numOrNull(percent) : null,
        months: kind === "desconto" && !forever ? numOrNull(months) : null,
        days: kind === "dias" ? numOrNull(days) : null,
        note,
      });
      if (!r.ok) return setError(r.error);
      toast.success(r.message ?? "Feito.");
      onDone();
    });
  };

  return (
    <form
      onSubmit={submit}
      noValidate
      className="mt-4 grid gap-4 rounded-xl border bg-muted/30 p-4"
    >
      {kind === "desconto" ? (
        <div className="grid gap-2">
          <Label>Desconto nas próximas cobranças</Label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={100}
              value={percent}
              onChange={(e) => setPercent(e.target.value)}
              className="w-20"
              aria-label="Desconto em %"
            />
            <span className="text-sm">% por</span>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={36}
              value={months}
              disabled={forever}
              onChange={(e) => setMonths(e.target.value)}
              className="w-20"
              aria-label="Meses"
            />
            <span className="text-sm">meses</span>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={forever}
                onChange={(e) => setForever(e.target.checked)}
                className="size-4 accent-[var(--primary)]"
              />
              Enquanto assinar
            </label>
          </div>
          <p className="text-sm text-muted-foreground">
            Depois dos meses, a cobrança volta ao preço cheio sozinha.
          </p>
        </div>
      ) : (
        <div className="grid gap-2">
          <Label>Mais dias de acesso, sem cobrança</Label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={365}
              value={days}
              onChange={(e) => setDays(e.target.value)}
              className="w-20"
              aria-label="Dias"
            />
            <span className="text-sm">dias</span>
          </div>
          <p className="text-sm text-muted-foreground">
            Soma aos dias da cortesia em vigor (ou começa hoje).
          </p>
        </div>
      )}
      <div className="grid gap-2">
        <Label>Motivo (opcional)</Label>
        <Input
          value={note}
          maxLength={500}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ex.: fechou na reunião de hoje"
        />
      </div>
      <p className="text-xs text-muted-foreground">{limitsText(limits)}</p>
      <FieldError message={error ?? undefined} />
      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          {overLimit
            ? "Pedir aprovação"
            : kind === "desconto"
              ? "Dar desconto"
              : "Liberar dias"}
        </Button>
      </div>
    </form>
  );
}
