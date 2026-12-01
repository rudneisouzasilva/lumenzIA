import { describe, expect, it } from "vitest";

import {
  brasiliaToUtc,
  daySlotsToShow,
  durationFor,
  utcToBrasilia,
  wantedTime,
  weekdayLabel,
  withWeekdays,
} from "@/lib/ai/agenda";
import { requiresEvaluation } from "@/lib/ai/evaluation";
import { checkFollowUpDate } from "@/lib/ai/follow-up";
import { nationalHolidayOn, nationalHolidays } from "@/lib/ai/holidays";
import {
  albumOf,
  calendarSection,
  firstReplyOnly,
  parseReply,
  type AssistantContext,
} from "@/lib/ai/prompt";
import { fixWeekdays } from "@/lib/ai/weekday-guard";
import { isValidCpf } from "@/lib/booking-fields";
import { normalizePhone, samePhone } from "@/lib/format";

/** Segunda-feira, 30/11/2026, 12h em Brasília. 01/12/2026 é terça. */
const MONDAY_NOON = new Date("2026-11-30T15:00:00Z");

describe("feriados nacionais", () => {
  it("calcula os feriados móveis pela Páscoa", () => {
    const names = (year: number) =>
      Object.fromEntries(
        nationalHolidays(year).map((h) => [h.name, `${h.day}/${h.month}`]),
      );
    // Páscoa de 2026: 05/04. De 2027: 28/03.
    expect(names(2026)).toMatchObject({
      Carnaval: "17/2",
      "Sexta-feira Santa": "3/4",
      "Corpus Christi": "4/6",
    });
    expect(names(2027)).toMatchObject({
      Carnaval: "9/2",
      "Sexta-feira Santa": "26/3",
      "Corpus Christi": "27/5",
    });
  });

  it("usa o dia de Brasília, não o do servidor", () => {
    // 25/12 às 23h30 em Brasília já é 26/12 em UTC.
    expect(nationalHolidayOn(new Date("2026-12-26T02:30:00Z"))).toBe("Natal");
    expect(nationalHolidayOn(new Date("2026-12-26T03:30:00Z"))).toBeNull();
    expect(nationalHolidayOn(new Date("2026-11-20T15:00:00Z"))).toBe(
      "Dia da Consciência Negra",
    );
  });
});

describe("trava do dia da semana", () => {
  it("corrige o dia da semana colado a uma data", () => {
    expect(fixWeekdays("Tenho quarta-feira, 01/12 às 10h", MONDAY_NOON)).toBe(
      "Tenho terça-feira, 01/12 às 10h",
    );
    expect(fixWeekdays("Pode ser 01/12 (quarta)?", MONDAY_NOON)).toBe(
      "Pode ser 01/12 (terça)?",
    );
    expect(fixWeekdays("sexta, dia 04/12", MONDAY_NOON)).toBe(
      "sexta, dia 04/12",
    );
  });

  it("corrige amanhã com o dia errado", () => {
    expect(fixWeekdays("Amanhã, quarta-feira, às 9h", MONDAY_NOON)).toBe(
      "Amanhã, terça-feira, às 9h",
    );
    expect(fixWeekdays("hoje (sexta) às 15h", MONDAY_NOON)).toBe(
      "hoje (segunda) às 15h",
    );
  });

  it("quando amanhã e a data não batem, vale a data", () => {
    expect(fixWeekdays("amanhã, quarta-feira, 02/12", MONDAY_NOON)).toBe(
      "quarta-feira, 02/12",
    );
  });

  it("data sem ano em dezembro que já passou é do ano que vem", () => {
    // 05/01/2027 é terça.
    expect(fixWeekdays("segunda, 05/01", MONDAY_NOON)).toBe("terça, 05/01");
  });

  it("não mexe em texto sem data nem em datas que não existem", () => {
    const texts = ["Atendemos de segunda a sexta.", "quarta, 31/02", "Oi!"];
    for (const t of texts) expect(fixWeekdays(t, MONDAY_NOON)).toBe(t);
  });
});

describe("horários da agenda", () => {
  it("converte Brasília ↔ UTC sem depender do fuso do servidor", () => {
    const utc = brasiliaToUtc("2026-12-01T09:30");
    expect(utc?.toISOString()).toBe("2026-12-01T12:30:00.000Z");
    expect(utcToBrasilia(utc!)).toBe("2026-12-01T09:30");
    expect(brasiliaToUtc("amanhã")).toBeNull();
    expect(brasiliaToUtc(undefined)).toBeNull();
  });

  it("entende o horário pedido em vários formatos", () => {
    expect(wantedTime({ horario: "9h" })).toBe("09:00");
    expect(wantedTime({ horario: "14:30" })).toBe("14:30");
    expect(wantedTime({ data_inicio: "2026-12-01T16:00" })).toBe("16:00");
    expect(wantedTime({ horario: "25:00" })).toBeNull();
    expect(wantedTime({})).toBeNull();
  });

  it("mostra os horários livres mais perto do pedido, em ordem", () => {
    const day = "2026-12-01";
    const slots = [
      "08:00",
      "09:00",
      "10:00",
      "11:00",
      "14:00",
      "15:00",
      "16:00",
    ].map((t) => brasiliaToUtc(`${day}T${t}`)!);
    const show = (wanted: string | null) =>
      daySlotsToShow(day, slots, 3, wanted).map(utcToBrasilia);
    expect(show(null)).toEqual([
      "2026-12-01T08:00",
      "2026-12-01T09:00",
      "2026-12-01T10:00",
    ]);
    expect(show("15:00")).toEqual([
      "2026-12-01T14:00",
      "2026-12-01T15:00",
      "2026-12-01T16:00",
    ]);
  });

  it("usa a duração do procedimento cadastrado, sem diferenciar maiúsculas", () => {
    const services = [{ name: "Botox", duration_minutes: 45 }];
    expect(durationFor(services, " botox ")).toBe(45);
    expect(durationFor(services, "Outro")).toBeGreaterThan(0);
  });

  it("acrescenta o dia da semana às datas que a agenda devolve", () => {
    expect(weekdayLabel("2026-12-01T10:00")).toBe("terça-feira, 01/12");
    expect(weekdayLabel("2026-02-30")).toBeNull();
    expect(
      withWeekdays({ horarios: [{ data_hora: "2026-12-04T10:00" }] }),
    ).toEqual({
      horarios: [
        { data_hora: "2026-12-04T10:00", data_hora_dia: "sexta-feira, 04/12" },
      ],
    });
  });

  it("calendário de 14 dias marca hoje, amanhã, feriado e dia fechado", () => {
    const text = calendarSection(
      { work_days: [1, 2, 3, 4, 5], works_on_holidays: false },
      new Date("2026-12-19T15:00:00Z"), // sábado
    );
    expect(text).toMatch(/19\/12\/2026.*hoje, clínica fechada/);
    expect(text).toMatch(/20\/12\/2026.*amanhã, clínica fechada/);
    expect(text).toMatch(/25\/12\/2026.*feriado: Natal, clínica fechada/);
    expect(text.split("\n")).toHaveLength(15);
  });
});

describe("avaliação obrigatória", () => {
  const services = [
    { name: "Botox", kind: "procedimento" },
    { name: "Avaliação", kind: "avaliacao" },
  ];
  it("só vale com a opção geral ligada e só para procedimento cadastrado", () => {
    const on = { require_evaluation: true, evaluation_validity_days: null };
    const off = { require_evaluation: false, evaluation_validity_days: null };
    expect(requiresEvaluation(on, services, "botox")).toBe(true);
    expect(requiresEvaluation(off, services, "Botox")).toBe(false);
    expect(requiresEvaluation(on, services, "Avaliação")).toBe(false);
    expect(requiresEvaluation(on, services, "Desconhecido")).toBe(false);
  });
});

describe("retomadas pedidas pela pessoa", () => {
  it("aceita de amanhã até cerca de um ano, e recusa o resto", () => {
    expect(checkFollowUpDate("2026-12-01", MONDAY_NOON)).toEqual({
      date: "2026-12-01",
    });
    expect(checkFollowUpDate("2026-11-30", MONDAY_NOON)).toHaveProperty(
      "error",
    );
    expect(checkFollowUpDate("2026-02-30", MONDAY_NOON)).toHaveProperty(
      "error",
    );
    expect(checkFollowUpDate("01/12/2026", MONDAY_NOON)).toHaveProperty(
      "error",
    );
    expect(checkFollowUpDate("2028-06-01", MONDAY_NOON)).toHaveProperty(
      "error",
    );
  });
});

describe("leitura da resposta da IA", () => {
  const img = (id: string, album: string | null = null) =>
    ({
      id,
      album,
      description: id,
      storage_path: id,
    }) as unknown as AssistantContext["images"][number];
  const images = [
    img("a"),
    img("b", "Antes e depois"),
    img("c", "antes e depois "),
  ];

  it("pedido de atendente vira aviso para a equipe e some do texto", () => {
    const r = parseReply("Vou chamar alguém da equipe. [[ESCALAR]]", images);
    expect(r.needsHuman).toBe(true);
    expect(r.text).toBe("Vou chamar alguém da equipe.");
  });

  it("resposta normal não chama a equipe", () => {
    const r = parseReply("O botox custa R$ 900.", images);
    expect(r).toMatchObject({ needsHuman: false, close: false, ignore: false });
  });

  it("foto de álbum manda o álbum inteiro; número inexistente não manda nada", () => {
    expect(
      parseReply("Veja [[FOTO:2]]", images).images.map((i) => i.id),
    ).toEqual(["b", "c"]);
    expect(
      parseReply("Veja [[FOTO:1]]", images).images.map((i) => i.id),
    ).toEqual(["a"]);
    expect(parseReply("Veja [[FOTO:9]]", images).images).toEqual([]);
    expect(albumOf(images[1], images)).toHaveLength(2);
  });

  it("marcador pela metade não aparece para o paciente", () => {
    expect(parseReply("Olha só [[FOTO:1", images).text).toBe("Olha só");
  });

  it("nunca manda mensagem vazia", () => {
    expect(parseReply("[[ENCERRAR]]", images)).toMatchObject({
      close: true,
      text: expect.stringMatching(/\S/),
    });
  });

  it("duas respostas grudadas (a IA inventando a fala do paciente) viram uma só", () => {
    expect(firstReplyOnly("Qual horário prefere?Prefiro de manhã")).toBe(
      "Qual horário prefere?",
    );
    const r = parseReply("Posso ajudar?Quero atendente [[ESCALAR]]", images);
    expect(r.text).toBe("Posso ajudar?");
    expect(r.needsHuman).toBe(true);
  });
});

describe("dados do paciente", () => {
  it("CPF só com dígitos verificadores certos", () => {
    expect(isValidCpf("52998224725")).toBe(true);
    expect(isValidCpf("52998224724")).toBe(false);
    expect(isValidCpf("11111111111")).toBe(false);
    expect(isValidCpf("123")).toBe(false);
  });

  it("telefone com e sem o nono dígito é a mesma pessoa", () => {
    expect(normalizePhone("(41) 99999-0000")).toBe("5541999990000");
    expect(samePhone("5541999990000", "554199990000")).toBe(true);
    expect(samePhone("5541999990000", "5541999990001")).toBe(false);
    expect(normalizePhone("123")).toBeNull();
  });
});

describe("resposta cortada depois de marcar", () => {
  it("reconhece o começo de frase solto e deixa passar respostas curtas completas", async () => {
    const { looksCut } = await import("@/lib/ai/prompt");
    expect(looksCut("Agendamento ag")).toBe(true);
    expect(looksCut("Agendamento ag\n[[ENCERRAR]]")).toBe(true);
    expect(looksCut("[[ENCERRAR]]")).toBe(true);
    expect(looksCut("Oi! Tudo bem?")).toBe(false);
    expect(looksCut("Combinado 😊")).toBe(false);
    expect(
      looksCut(
        "Pronto, sua avaliação ficou marcada para sexta às 14h com o Dr. Guilherme",
      ),
    ).toBe(false);
  });

  it("monta a confirmação a partir do agendamento feito", async () => {
    const { bookingConfirmation } = await import("@/lib/ai/engine");
    expect(
      bookingConfirmation([
        {
          name: "criar_agendamento",
          args: { data_hora: "2026-12-04T14:00" },
          result: {
            ok: true,
            data_hora: "2026-12-04T14:00",
            profissional: "Dr. Guilherme",
          },
        },
      ]),
    ).toBe(
      "Pronto! Seu horário ficou marcado para sexta-feira, 04/12, às 14:00 com Dr. Guilherme. Se precisar de algo, é só me chamar.",
    );
    expect(
      bookingConfirmation([
        {
          name: "criar_agendamento",
          args: {},
          result: { erro: "Este horário já passou." },
        },
      ]),
    ).toBeNull();
  });
});
