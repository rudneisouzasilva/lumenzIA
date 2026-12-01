/**
 * Cupons, descontos e margem dos vendedores (migração 0050): tipos e textos usados no admin.
 * Funções puras, sem consulta ao banco.
 */
import { discountLabel } from "@/lib/billing/price";

export type SellerLimits = {
  unlimited: boolean;
  maxPercent: number;
  maxMonths: number;
  maxGrantDays: number;
  maxActiveCoupons: number;
};

export type CouponPlan = { code: string; name: string };

export type CouponRow = {
  id: string;
  code: string;
  kind: "acesso" | "desconto";
  grantDays: number | null;
  grantPlanName: string | null;
  percent: number | null;
  months: number | null;
  planCodes: string[] | null;
  expiresAt: string | null;
  /** Já passou da validade (calculado no servidor). */
  expired: boolean;
  maxUses: number | null;
  uses: number;
  status: "ativo" | "pendente" | "recusado" | "pausado";
  note: string;
  createdBy: string | null;
  createdByName: string;
  createdAt: string;
  paying: number;
};

export type DiscountRow = {
  id: string;
  clinicName: string;
  kind: "desconto" | "dias";
  percent: number | null;
  months: number | null;
  days: number | null;
  note: string;
  status: "pendente" | "aprovado" | "aplicado" | "recusado" | "erro";
  error: string | null;
  requestedBy: string | null;
  requestedByName: string;
  createdAt: string;
};

/** Linha de admin_seller_limits_get → margem de quem está logado. */
export function toSellerLimits(
  l:
    | {
        unlimited: boolean;
        max_percent: number;
        max_months: number;
        max_grant_days: number;
        max_active_coupons: number;
      }
    | undefined,
): SellerLimits {
  return {
    unlimited: l?.unlimited ?? false,
    maxPercent: l?.max_percent ?? 0,
    maxMonths: l?.max_months ?? 0,
    maxGrantDays: l?.max_grant_days ?? 0,
    maxActiveCoupons: l?.max_active_coupons ?? 0,
  };
}

/** "Sua margem: até 10% por 3 meses, 14 dias liberados, 5 cupons ativos." */
export function limitsText(l: SellerLimits) {
  if (l.unlimited) return "Você é o dono: não tem limite.";
  return `Sua margem: até ${l.maxPercent}% por ${l.maxMonths} ${l.maxMonths === 1 ? "mês" : "meses"}, ${l.maxGrantDays} dias de acesso liberado e ${l.maxActiveCoupons} cupons ativos. Acima disso, o pedido vai para aprovação.`;
}

/** O que o cupom dá, em poucas palavras. */
export function couponBenefit(c: {
  kind: "acesso" | "desconto";
  grantDays: number | null;
  grantPlanName: string | null;
  percent: number | null;
  months: number | null;
}) {
  return c.kind === "acesso"
    ? `${c.grantDays} dias grátis${c.grantPlanName ? ` no plano ${c.grantPlanName}` : ""}`
    : discountLabel(c.percent ?? 0, c.months);
}
