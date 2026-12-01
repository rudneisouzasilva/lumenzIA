import { describe, expect, it } from "vitest";

import { priceChangeEmail } from "@/lib/billing/price-change";
import {
  brazilDayStart,
  earliestEffectiveDate,
  reminderDue,
} from "@/lib/billing/price";

const NOW = Date.parse("2026-12-01T15:00:00Z");

describe("data do reajuste", () => {
  it("aumento precisa de 30 dias de aviso", () => {
    expect(earliestEffectiveDate(19700, 21700, NOW)).toBe("2026-12-31");
  });
  it("redução pode valer a partir de amanhã", () => {
    expect(earliestEffectiveDate(19700, 17700, NOW)).toBe("2026-12-02");
  });
  it("conta o dia no horário de Brasília", () => {
    // 01/12 às 23h30 em Brasília (02:30 UTC do dia 2): amanhã é 02/12.
    expect(
      earliestEffectiveDate(19700, 17700, Date.parse("2026-12-02T02:30:00Z")),
    ).toBe("2026-12-02");
    expect(brazilDayStart("2027-01-15")).toBe("2027-01-15T00:00:00-03:00");
  });
});

describe("lembrete 7 dias antes", () => {
  const effective = "2027-01-15T03:00:00Z";
  it("sai a partir de 7 dias antes", () => {
    expect(
      reminderDue(
        effective,
        "2026-12-01T13:00:00Z",
        Date.parse("2027-01-08T13:00:00Z"),
      ),
    ).toBe(true);
    expect(
      reminderDue(
        effective,
        "2026-12-01T13:00:00Z",
        Date.parse("2027-01-07T13:00:00Z"),
      ),
    ).toBe(false);
  });
  it("não repete para quem recebeu o aviso nessa última semana", () => {
    expect(
      reminderDue(
        effective,
        "2027-01-10T13:00:00Z",
        Date.parse("2027-01-12T13:00:00Z"),
      ),
    ).toBe(false);
  });
});

describe("e-mail do reajuste", () => {
  const change = {
    id: "x",
    planName: "Essencial",
    oldCents: 19700,
    newCents: 21700,
    effectiveAt: "2027-01-15T03:00:00Z",
  };
  const who = { clinicName: "Clínica Bella", firstName: "Ana" };

  it("aviso de aumento com valores e data", () => {
    const m = priceChangeEmail("aviso", change, who, null);
    expect(m.subject).toContain("vai mudar de preço");
    expect(m.text).toContain("Olá, Ana!");
    expect(m.text).toMatch(/R\$\s?197(,00)?/);
    expect(m.text).toMatch(/R\$\s?217(,00)?/);
    expect(m.text).toContain("15 de janeiro de 2027");
    expect(m.text).toContain("O período que você já pagou não muda");
  });
  it("com desconto, mostra o valor que será cobrado", () => {
    const m = priceChangeEmail("lembrete", change, who, 20);
    expect(m.text).toMatch(/R\$\s?173,60/);
  });
  it("redução vira boa notícia", () => {
    const m = priceChangeEmail(
      "aviso",
      { ...change, newCents: 17700 },
      who,
      null,
    );
    expect(m.subject).toContain("mais barato");
  });
  it("cancelamento diz que o preço continua", () => {
    const m = priceChangeEmail("cancelado", change, who, null);
    expect(m.text).toContain("foi cancelada");
    expect(m.text).toMatch(/continua R\$\s?197(,00)?/);
  });
});
