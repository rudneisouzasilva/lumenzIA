import { afterEach, describe, expect, it, vi } from "vitest";

import { followUpDueAt } from "@/lib/ai/follow-up";
import { inSendWindow } from "@/lib/jobs/follow-ups";
import { birthdayKeys } from "@/lib/jobs/relationship";
import { summaryText, type WeeklyStats } from "@/lib/jobs/weekly-summary";
import { isStaleDelivery, whatsappTime } from "@/lib/whatsapp/conversations";

afterEach(() => vi.unstubAllEnvs());

describe("aniversários", () => {
  it("dia comum: só quem nasceu hoje", () => {
    expect(birthdayKeys("2026-07-15")).toEqual(["07-15"]);
  });

  it("quem nasceu em 29/02 recebe em 01/03 nos anos que não são bissextos", () => {
    expect(birthdayKeys("2026-03-01")).toEqual(["03-01", "02-29"]);
    expect(birthdayKeys("2100-03-01")).toEqual(["03-01", "02-29"]);
  });

  it("em ano bissexto, cada um no seu dia (sem mensagem dobrada)", () => {
    expect(birthdayKeys("2028-02-29")).toEqual(["02-29"]);
    expect(birthdayKeys("2028-03-01")).toEqual(["03-01"]);
    expect(birthdayKeys("2000-03-01")).toEqual(["03-01"]);
  });
});

describe("horário das retomadas", () => {
  const clinic = {
    name: "Clínica",
    assistant_name: "Lumi",
    work_days: [1, 2, 3, 4, 5],
    work_hours_start: "09:00:00",
    work_hours_end: "18:00:00",
    works_on_holidays: false,
    conversation_timeout_hours: null,
  };
  // Horários em Brasília (UTC-3).
  const at = (iso: string) => new Date(`${iso}-03:00`);

  it("só sai no expediente da clínica", () => {
    expect(inSendWindow(clinic, at("2026-12-01T10:00:00"))).toBe(true);
    expect(inSendWindow(clinic, at("2026-12-01T08:59:00"))).toBe(false);
    expect(inSendWindow(clinic, at("2026-12-01T18:00:00"))).toBe(false);
    expect(inSendWindow(clinic, at("2026-12-05T10:00:00"))).toBe(false); // sábado
  });

  it("não sai em feriado, a não ser que a clínica abra", () => {
    const natal = at("2026-12-25T10:00:00"); // sexta
    expect(inSendWindow(clinic, natal)).toBe(false);
    expect(inSendWindow({ ...clinic, works_on_holidays: true }, natal)).toBe(
      true,
    );
  });

  it("nunca de madrugada nem à noite, mesmo com expediente longo", () => {
    const long = {
      ...clinic,
      work_hours_start: "06:00",
      work_hours_end: "23:00",
    };
    expect(inSendWindow(long, at("2026-12-01T07:00:00"))).toBe(false);
    expect(inSendWindow(long, at("2026-12-01T21:00:00"))).toBe(false);
    expect(inSendWindow(long, at("2026-12-01T19:30:00"))).toBe(true);
  });

  it("sem horário cadastrado: segunda a sábado, das 9h às 18h", () => {
    const empty = {
      ...clinic,
      work_days: [],
      work_hours_start: null,
      work_hours_end: null,
    };
    expect(inSendWindow(empty, at("2026-12-05T10:00:00"))).toBe(true); // sábado
    expect(inSendWindow(empty, at("2026-12-06T10:00:00"))).toBe(false); // domingo
  });

  it("a retomada do dia marcado sai às 10h de Brasília", () => {
    expect(followUpDueAt("2026-12-10")).toBe("2026-12-10T13:00:00.000Z");
  });
});

describe("mensagem reentregue pela Meta dias depois", () => {
  it("a IA só responde mensagem recente (até 10 minutos)", () => {
    const now = Date.parse("2026-12-01T12:00:00Z");
    expect(isStaleDelivery(now - 5 * 60_000, now)).toBe(false);
    expect(isStaleDelivery(now - 11 * 60_000, now)).toBe(true);
    expect(isStaleDelivery(undefined, now)).toBe(false);
    expect(whatsappTime("1764590400")).toBe("2025-12-01T12:00:00.000Z");
    expect(whatsappTime(undefined)).toBeUndefined();
  });
});

describe("resumo semanal", () => {
  const stats: WeeklyStats = {
    conversations: 12,
    aiReplies: 1,
    aiBookings: 3,
    handedToTeam: 0,
    waitingTeam: 2,
    nextWeekAppointments: 5,
    toFollowUp: 0,
    quotaUsed: 850,
    quota: 1000,
  };

  it("traz os números, com singular e plural certos e os links do painel", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.exemplo.com/");
    const text = summaryText("Clínica Sol", "Ana", stats);
    expect(text).toContain("Ana, aqui está a semana da Clínica Sol");
    expect(text).toContain("12 conversas novas");
    expect(text).toContain("1 resposta enviada");
    expect(text).toContain(
      "2 pessoas esperando resposta agora: https://app.exemplo.com/painel/atendimento",
    );
    expect(text).not.toContain("Vale retomar");
    expect(text).toContain("(85%)");
    expect(text).toContain("https://app.exemplo.com/assinatura#trocar-plano");
  });

  it("abaixo de 80% da cota não fala em trocar de plano", () => {
    const text = summaryText("Clínica Sol", "Ana", {
      ...stats,
      quotaUsed: 100,
    });
    expect(text).not.toContain("trocar-plano");
    expect(text).not.toContain("null");
  });

  it("nunca traz nome ou telefone de paciente", () => {
    const text = summaryText("Clínica Sol", "Ana", stats);
    expect(text).not.toMatch(/\d{10,}/);
  });
});
