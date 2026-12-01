import { describe, expect, it } from "vitest";

import { brasiliaToUtc, requestedSlotReason } from "@/lib/ai/agenda";
import {
  afterClosureParams,
  closureReason,
  isClosedOn,
  upcomingClosures,
  withoutClosures,
} from "@/lib/ai/closures";
import { withinOpeningHours } from "@/lib/ai/google-agenda";
import { calendarSection } from "@/lib/ai/prompt";
import { inSendWindow } from "@/lib/jobs/follow-ups";
import { closureSchema } from "@/lib/painel/validation";

// Seg a sáb, 09:00 às 18:00. Fecha no dia 11/12 (pontual) e no recesso de 21/12 a 04/01.
const clinic = {
  work_days: [1, 2, 3, 4, 5, 6],
  work_hours_start: "09:00:00",
  work_hours_end: "18:00:00",
  works_on_holidays: false,
  closures: [
    {
      starts_on: "2026-12-21",
      ends_on: "2027-01-04",
      note: "férias coletivas",
    },
    { starts_on: "2026-12-11", ends_on: "2026-12-11", note: "" },
  ],
};

describe("dias fechados da clínica", () => {
  it("vale do primeiro ao último dia, inclusive, e no dia pontual", () => {
    expect(isClosedOn("2026-12-10", clinic)).toBe(false);
    expect(isClosedOn("2026-12-11T14:00", clinic)).toBe(true);
    expect(isClosedOn("2026-12-20", clinic)).toBe(false);
    expect(isClosedOn("2026-12-21", clinic)).toBe(true);
    expect(isClosedOn("2027-01-04", clinic)).toBe(true);
    expect(isClosedOn("2027-01-05", clinic)).toBe(false);
    expect(isClosedOn("2026-12-25", { closures: [] })).toBe(false);
  });

  it("explica o fechamento, o motivo e quando volta", () => {
    expect(closureReason("2026-12-28", clinic)).toBe(
      "A clínica estará fechada de 21/12/2026 a 04/01/2027 (férias coletivas) e não atende nesse período. Os atendimentos voltam em 05/01/2027.",
    );
    expect(closureReason("2026-12-11", clinic)).toBe(
      "A clínica estará fechada em 11/12/2026 e não atende nesse período. Os atendimentos voltam em 12/12/2026.",
    );
    expect(closureReason("2026-12-12", clinic)).toBe("");
  });

  it("fechamentos que já passaram não entram no prompt", () => {
    expect(upcomingClosures(clinic, "2026-12-12")).toEqual([
      "de 21/12/2026 a 04/01/2027 (férias coletivas)",
    ]);
    expect(upcomingClosures(clinic, "2027-01-05")).toEqual([]);
  });

  it("a agenda do Google não oferece nem aceita horário em dia fechado", () => {
    expect(
      withinOpeningHours(brasiliaToUtc("2026-12-22T10:00")!, 60, clinic),
    ).toBe(false);
    expect(
      withinOpeningHours(brasiliaToUtc("2026-12-11T10:00")!, 60, clinic),
    ).toBe(false);
    expect(
      withinOpeningHours(brasiliaToUtc("2026-12-18T10:00")!, 60, clinic),
    ).toBe(true);
  });

  it("tira da lista os horários dos dias fechados (qualquer sistema de agenda)", () => {
    const result = withoutClosures(
      {
        horario_pedido: "2026-12-22T14:00",
        horario_pedido_livre: true,
        horarios_livres: [
          { data_hora: "2026-12-19T10:00" },
          { data_hora: "2026-12-22T14:00" },
          { data_hora: "2027-01-05T09:00" },
        ],
      },
      clinic,
    );
    expect(result.horario_pedido_livre).toBe(false);
    expect(result.horarios_livres).toEqual([
      { data_hora: "2026-12-19T10:00" },
      { data_hora: "2027-01-05T09:00" },
    ]);
  });

  it("o motivo do horário recusado é o fechamento", () => {
    expect(
      requestedSlotReason(
        "2026-12-28T14:00",
        clinic,
        "",
        new Date("2026-12-01T12:00:00Z"),
      ),
    ).toContain("fechada de 21/12/2026 a 04/01/2027");
  });

  it("pedido num dia fechado busca a semana da volta", () => {
    expect(
      afterClosureParams(
        { data_inicio: "2026-12-28", data_fim: "2026-12-28", horario: "14:00" },
        clinic,
      )?.params,
    ).toEqual({
      data_inicio: "2027-01-05",
      data_fim: "2027-01-11",
      horario: "14:00",
    });
    expect(
      afterClosureParams(
        { data_inicio: "2026-12-10", data_fim: "2026-12-12" },
        clinic,
      ),
    ).toBeNull();
  });

  it("o calendário da IA marca os dias fechados", () => {
    const text = calendarSection(clinic, new Date("2026-12-10T15:00:00Z"));
    expect(text).toMatch(/10\/12\/2026.*hoje\n/);
    expect(text).toMatch(/11\/12\/2026.*clínica fechada \(fechamento/);
    expect(text).toMatch(/22\/12\/2026.*clínica fechada \(fechamento/);
  });

  it("retomadas não saem em dia fechado", () => {
    const c = {
      ...clinic,
      name: "Clínica",
      assistant_name: "Lumi",
      conversation_timeout_hours: null,
    };
    expect(inSendWindow(c, new Date("2026-12-18T10:00:00-03:00"))).toBe(true);
    expect(inSendWindow(c, new Date("2026-12-22T10:00:00-03:00"))).toBe(false);
  });

  it("no painel, um dia só ou um período na ordem certa", () => {
    expect(
      closureSchema.safeParse({ start: "2026-12-11", end: "", note: "" })
        .success,
    ).toBe(true);
    expect(
      closureSchema.safeParse({
        start: "2026-12-21",
        end: "2027-01-04",
        note: "recesso",
      }).success,
    ).toBe(true);
    expect(
      closureSchema.safeParse({
        start: "2026-12-21",
        end: "2026-12-01",
        note: "",
      }).success,
    ).toBe(false);
    expect(
      closureSchema.safeParse({ start: "", end: "", note: "" }).success,
    ).toBe(false);
  });
});
