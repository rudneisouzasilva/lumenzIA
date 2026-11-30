import { describe, expect, it } from "vitest";

import {
  isContactDue,
  ownerWhatsappLink,
  salesStage,
  todayInBrazil,
} from "@/lib/admin/sales";

const NOW = Date.parse("2026-11-30T15:00:00Z");
const future = "2026-12-20T00:00:00Z";
const past = "2026-11-01T00:00:00Z";
const base = {
  plan_name: "Essencial",
  is_grant: false,
  subscription_status: "authorized",
  current_period_end: future,
  grace_until: null,
};

describe("situação comercial da clínica (aba Vendas)", () => {
  it("separa quem não assinou, cortesia, pagante e quem cancelou", () => {
    expect(salesStage({ ...base, plan_name: null }, NOW)).toBe("nao_assinou");
    expect(salesStage({ ...base, is_grant: true }, NOW)).toBe("cortesia");
    expect(salesStage(base, NOW)).toBe("pagante");
    expect(salesStage({ ...base, subscription_status: "cancelled" }, NOW)).toBe(
      "cancelou",
    );
  });

  it("depois do fim: tolerância é pagamento recusado; cortesia acabada volta a 'não assinou'", () => {
    expect(
      salesStage(
        { ...base, current_period_end: past, grace_until: future },
        NOW,
      ),
    ).toBe("recusado");
    expect(salesStage({ ...base, current_period_end: past }, NOW)).toBe(
      "vencida",
    );
    expect(
      salesStage({ ...base, is_grant: true, current_period_end: past }, NOW),
    ).toBe("nao_assinou");
  });

  it("próximo contato vence no dia, no horário de Brasília", () => {
    // 01:00 UTC do dia 1º ainda é dia 30 em Brasília.
    const lateNight = Date.parse("2026-12-01T01:00:00Z");
    expect(todayInBrazil(lateNight)).toBe("2026-11-30");
    expect(isContactDue("2026-11-30", lateNight)).toBe(true);
    expect(isContactDue("2026-12-01", lateNight)).toBe(false);
    expect(isContactDue("2026-11-20", lateNight)).toBe(true);
    expect(isContactDue(null, lateNight)).toBe(false);
  });

  it("link do WhatsApp usa o número com código do país e o primeiro nome", () => {
    const link = ownerWhatsappLink("5513999990000", "Ana Souza", "cortesia");
    expect(link).toMatch(/^https:\/\/wa\.me\/5513999990000\?text=/);
    expect(decodeURIComponent(link!.split("text=")[1])).toMatch(/^Olá, Ana!/);
    expect(ownerWhatsappLink(null, "Ana", "pagante")).toBeNull();
    expect(ownerWhatsappLink("123", "Ana", "pagante")).toBeNull();
  });
});
