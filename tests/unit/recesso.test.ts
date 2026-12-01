import { describe, expect, it } from "vitest";

import { brasiliaToUtc, requestedSlotReason } from "@/lib/ai/agenda";
import { withinOpeningHours } from "@/lib/ai/google-agenda";
import { calendarSection } from "@/lib/ai/prompt";
import {
  afterRecessParams,
  inRecess,
  recessAhead,
  recessPeriod,
  recessReason,
  withoutRecess,
} from "@/lib/ai/recess";
import { inSendWindow } from "@/lib/jobs/follow-ups";
import { hoursSchema } from "@/lib/painel/validation";

// Seg a sáb, 09:00 às 18:00, recesso de 21/12/2026 a 04/01/2027.
const clinic = {
  work_days: [1, 2, 3, 4, 5, 6],
  work_hours_start: "09:00:00",
  work_hours_end: "18:00:00",
  works_on_holidays: false,
  recess_start: "2026-12-21",
  recess_end: "2027-01-04",
  recess_note: "férias coletivas",
};

describe("recesso da clínica", () => {
  it("vale do primeiro ao último dia, inclusive", () => {
    expect(inRecess("2026-12-20", clinic)).toBe(false);
    expect(inRecess("2026-12-21", clinic)).toBe(true);
    expect(inRecess("2026-12-30T14:00", clinic)).toBe(true);
    expect(inRecess("2027-01-04", clinic)).toBe(true);
    expect(inRecess("2027-01-05", clinic)).toBe(false);
  });

  it("sem datas (ou datas trocadas) não tem recesso", () => {
    expect(recessPeriod({ recess_start: null, recess_end: null })).toBeNull();
    expect(
      recessPeriod({ recess_start: "2027-01-04", recess_end: "2026-12-21" }),
    ).toBeNull();
    expect(inRecess("2026-12-25", {})).toBe(false);
  });

  it("explica o período, o motivo e quando volta", () => {
    expect(recessReason(clinic)).toBe(
      "A clínica estará de recesso de 21/12/2026 a 04/01/2027 (férias coletivas) e não atende nesse período. Os atendimentos voltam em 05/01/2027.",
    );
  });

  it("recesso que já passou não vale mais", () => {
    expect(recessAhead(clinic, "2027-01-04")).toBe(true);
    expect(recessAhead(clinic, "2027-01-05")).toBe(false);
  });

  it("a agenda do Google não oferece nem aceita horário no recesso", () => {
    expect(
      withinOpeningHours(brasiliaToUtc("2026-12-22T10:00")!, 60, clinic),
    ).toBe(false);
    expect(
      withinOpeningHours(brasiliaToUtc("2026-12-18T10:00")!, 60, clinic),
    ).toBe(true);
  });

  it("tira da lista os horários do recesso (qualquer sistema de agenda)", () => {
    const result = withoutRecess(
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

  it("o motivo do horário recusado é o recesso", () => {
    expect(
      requestedSlotReason(
        "2026-12-28T14:00",
        clinic,
        "",
        new Date("2026-12-01T12:00:00Z"),
      ),
    ).toContain("recesso de 21/12/2026 a 04/01/2027");
  });

  it("pedido dentro do recesso busca a semana da volta", () => {
    expect(
      afterRecessParams(
        { data_inicio: "2026-12-28", data_fim: "2026-12-28", horario: "14:00" },
        clinic,
      ),
    ).toEqual({
      data_inicio: "2027-01-05",
      data_fim: "2027-01-11",
      horario: "14:00",
    });
    expect(
      afterRecessParams(
        { data_inicio: "2026-12-10", data_fim: "2026-12-12" },
        clinic,
      ),
    ).toBeNull();
  });

  it("o calendário da IA marca os dias do recesso", () => {
    const text = calendarSection(clinic, new Date("2026-12-18T15:00:00Z"));
    expect(text).toMatch(/18\/12\/2026.*hoje\n/);
    expect(text).toMatch(/21\/12\/2026.*recesso, clínica fechada/);
    expect(text).toMatch(/25\/12\/2026.*recesso, clínica fechada/);
  });

  it("retomadas não saem durante o recesso", () => {
    const c = {
      ...clinic,
      name: "Clínica",
      assistant_name: "Lumi",
      conversation_timeout_hours: null,
    };
    expect(inSendWindow(c, new Date("2026-12-18T10:00:00-03:00"))).toBe(true);
    expect(inSendWindow(c, new Date("2026-12-22T10:00:00-03:00"))).toBe(false);
  });

  it("no painel, recesso ligado pede as duas datas na ordem certa", () => {
    const base = {
      workDays: [1, 2, 3, 4, 5],
      start: "09:00",
      end: "18:00",
      worksOnHolidays: false,
      extraClosedDates: "",
      recessOn: true,
      recessStart: "2026-12-21",
      recessEnd: "2027-01-04",
      recessNote: "",
    };
    expect(hoursSchema.safeParse(base).success).toBe(true);
    expect(hoursSchema.safeParse({ ...base, recessEnd: "" }).success).toBe(
      false,
    );
    expect(
      hoursSchema.safeParse({ ...base, recessEnd: "2026-12-01" }).success,
    ).toBe(false);
    expect(
      hoursSchema.safeParse({ ...base, recessOn: false, recessEnd: "" })
        .success,
    ).toBe(true);
  });
});
