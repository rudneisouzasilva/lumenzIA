import { describe, expect, it } from "vitest";

import { couponBenefit, limitsText, toSellerLimits } from "@/lib/admin/coupons";
import {
  FREE_FOREVER_UNTIL,
  discountLabel,
  discountedPrice,
  freeCouponPeriod,
  pendingCouponValid,
} from "@/lib/billing/price";

describe("preço com desconto", () => {
  it("arredonda ao centavo", () => {
    expect(discountedPrice(19700, 20)).toBe(15760);
    expect(discountedPrice(19700, 33)).toBe(13199);
  });
  it("sem desconto, preço cheio", () => {
    expect(discountedPrice(19700, null)).toBe(19700);
    expect(discountedPrice(19700, 0)).toBe(19700);
  });
  it("100% não fica negativo", () => {
    expect(discountedPrice(19700, 100)).toBe(0);
  });
  it("descreve o prazo", () => {
    expect(discountLabel(20, 3)).toBe("20% por 3 meses");
    expect(discountLabel(20, 1)).toBe("20% por 1 mês");
    expect(discountLabel(15, null)).toBe("15% enquanto assinar");
  });
});

describe("cupons e margem", () => {
  it("resume o que o cupom dá", () => {
    expect(
      couponBenefit({
        kind: "acesso",
        grantDays: 14,
        grantPlanName: "Essencial",
        percent: null,
        months: null,
      }),
    ).toBe("14 dias grátis no plano Essencial");
    expect(
      couponBenefit({
        kind: "desconto",
        grantDays: null,
        grantPlanName: null,
        percent: 10,
        months: 3,
      }),
    ).toBe("10% por 3 meses");
  });
  it("sem linha do banco, margem zerada (tudo pede aprovação)", () => {
    expect(toSellerLimits(undefined)).toEqual({
      unlimited: false,
      maxPercent: 0,
      maxMonths: 0,
      maxGrantDays: 0,
      maxActiveCoupons: 0,
    });
  });
  it("o dono não tem limite", () => {
    expect(
      limitsText(
        toSellerLimits({
          unlimited: true,
          max_percent: 100,
          max_months: 36,
          max_grant_days: 365,
          max_active_coupons: 100,
        }),
      ),
    ).toMatch(/não tem limite/);
  });
});

describe("cupom de 100%", () => {
  const now = Date.parse("2026-12-01T14:00:00Z");
  it("12 meses grátis: cobra no dia anterior ao fim", () => {
    const p = freeCouponPeriod(12, [], now);
    expect(p.until).toBe("2027-12-01T14:00:00.000Z");
    expect(p.firstCharge).toBe("2027-11-30T14:00:00.000Z");
  });
  it("começa depois do acesso que a clínica já tem", () => {
    const grantEnd = Date.parse("2026-12-15T00:00:00Z");
    const p = freeCouponPeriod(3, [grantEnd, 0], now);
    expect(p.until).toBe("2027-03-15T00:00:00.000Z");
  });
  it("sem prazo: grátis enquanto assinar, sem cobrança", () => {
    expect(freeCouponPeriod(null, [], now)).toEqual({
      until: FREE_FOREVER_UNTIL,
      firstCharge: null,
    });
  });
});

describe("cupom aplicado sem assinar", () => {
  const now = Date.parse("2026-12-01T15:00:00Z");
  it("vale por 1 hora", () => {
    expect(pendingCouponValid("2026-12-01T14:10:00Z", now)).toBe(true);
    expect(pendingCouponValid("2026-12-01T13:59:00Z", now)).toBe(false);
  });
  it("sem data (aplicado antes da mudança) não vale", () => {
    expect(pendingCouponValid(null, now)).toBe(false);
  });
});
