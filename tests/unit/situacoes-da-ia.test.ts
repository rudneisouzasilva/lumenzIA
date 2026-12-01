import { describe, expect, it } from "vitest";

import {
  brasiliaToUtc,
  explainRequestedSlot,
  nearestSlots,
  nextWeekParams,
  requestedDayIn,
  requestedSlotReason,
} from "@/lib/ai/agenda";
import {
  forbidsPrices,
  lastProfessionalNamed,
  looksBroken,
  parseReply,
  professionalAlreadyAsked,
  timesIn,
  unverifiedTimes,
  waitsForAnswer,
  wantsReschedule,
  withoutPrices,
} from "@/lib/ai/prompt";
import { fixWeekdays } from "@/lib/ai/weekday-guard";
import { withinOpeningHours } from "@/lib/ai/google-agenda";
import { isTextLike, messageText } from "@/lib/whatsapp/message-text";

// Seg a sex, 09:00 às 18:00, fechada em feriados.
const clinic = {
  work_days: [1, 2, 3, 4, 5],
  work_hours_start: "09:00:00",
  work_hours_end: "18:00:00",
  works_on_holidays: false,
};
const at = (s: string) => brasiliaToUtc(s)!;

describe("agendamento só dentro do expediente", () => {
  it("aceita um horário dentro do expediente, mesmo fora da grade de 30 min", () => {
    expect(withinOpeningHours(at("2026-12-02T14:00"), 60, clinic)).toBe(true);
    expect(withinOpeningHours(at("2026-12-02T14:15"), 30, clinic)).toBe(true);
    expect(withinOpeningHours(at("2026-12-02T09:00"), 60, clinic)).toBe(true);
    expect(withinOpeningHours(at("2026-12-02T17:00"), 60, clinic)).toBe(true);
  });

  it("recusa madrugada, antes de abrir e procedimento que passa do fechamento", () => {
    expect(withinOpeningHours(at("2026-12-02T03:00"), 60, clinic)).toBe(false);
    expect(withinOpeningHours(at("2026-12-02T08:30"), 60, clinic)).toBe(false);
    expect(withinOpeningHours(at("2026-12-02T17:30"), 60, clinic)).toBe(false);
  });

  it("recusa dia fechado e feriado nacional", () => {
    expect(withinOpeningHours(at("2026-12-06T10:00"), 60, clinic)).toBe(false); // domingo
    expect(withinOpeningHours(at("2026-12-25T10:00"), 60, clinic)).toBe(false); // Natal (sexta)
    expect(
      withinOpeningHours(at("2026-12-25T10:00"), 60, {
        ...clinic,
        works_on_holidays: true,
      }),
    ).toBe(true);
  });
});

describe("foto e vídeo no WhatsApp", () => {
  it("com legenda, a IA responde à legenda", () => {
    const msg = { type: "image", image: { caption: "Quanto custa isso?" } };
    expect(isTextLike(msg)).toBe(true);
    expect(messageText(msg)).toBe("📷 Foto: Quanto custa isso?");
    expect(
      isTextLike({ type: "video", video: { caption: "Fica assim?" } }),
    ).toBe(true);
  });

  it("sem legenda, áudio e figurinha seguem com o aviso de só texto", () => {
    expect(isTextLike({ type: "image", image: {} })).toBe(false);
    expect(isTextLike({ type: "image", image: { caption: "  " } })).toBe(false);
    expect(isTextLike({ type: "audio" })).toBe(false);
    expect(isTextLike({ type: "sticker" })).toBe(false);
  });
});

describe("encerrar só quando não espera resposta", () => {
  it("ignora o encerramento quando a resposta termina com uma pergunta", () => {
    expect(
      parseReply(
        "Excelente, Juliana. Poderia me informar seu WhatsApp com DDD?\n[[ENCERRAR]]",
        [],
      ).close,
    ).toBe(false);
    expect(
      parseReply(
        "Aceitamos Pix. Posso agendar sua avaliação? 😊\n[[ENCERRAR]]",
        [],
      ).close,
    ).toBe(false);
  });

  it("mantém o encerramento na despedida ou sem pergunta", () => {
    expect(
      parseReply(
        "Agendamento confirmado! Se for só isso, encerro em 10 minutos.\n[[ENCERRAR]]",
        [],
      ).close,
    ).toBe(true);
    expect(
      parseReply("Pronto! Posso ajudar em algo mais?\n[[ENCERRAR]]", []).close,
    ).toBe(true);
    expect(waitsForAnswer("Tem mais alguma dúvida?")).toBe(false);
    expect(waitsForAnswer("Qual horário prefere?")).toBe(true);
  });
});

describe("pergunta do profissional só uma vez", () => {
  const names = ["dr Guilherme Gatyssimo", "dra Sandra Belyssima"];
  const ask = {
    role: "model" as const,
    text: "Com qual profissional prefere: dr Guilherme Gatyssimo ou dra Sandra Belyssima?",
  };
  it("avisa quando já perguntou e a pessoa não escolheu", () => {
    expect(
      professionalAlreadyAsked(names, [
        { role: "user", text: "quero marcar" },
        ask,
        { role: "user", text: "quinta 9h" },
      ]),
    ).toBe(true);
  });
  it("não avisa quando a pessoa escolheu, nunca perguntou ou só há um profissional", () => {
    expect(
      professionalAlreadyAsked(names, [
        ask,
        { role: "user", text: "com a Sandra" },
      ]),
    ).toBe(false);
    expect(
      professionalAlreadyAsked(names, [{ role: "user", text: "oi" }]),
    ).toBe(false);
    expect(professionalAlreadyAsked(["dra Sandra"], [ask])).toBe(false);
  });
});

describe("resposta quebrada e hífen do gpt-oss", () => {
  it("reconhece a resposta degenerada", () => {
    expect(
      looksBroken(
        "Remarquei ​   ​  ​  ​ ...  …\n\n...  ... ............\n\nThe answer is......…\n\nOops!...",
      ),
    ).toBe(true);
    expect(
      looksBroken(
        "Pronto! Seu horário ficou marcado para sábado, 05/12, às 10:00...",
      ),
    ).toBe(false);
  });
  it("troca o hífen inseparável e corrige o dia da semana", () => {
    // 01/12/2026 é terça.
    const now = new Date("2026-12-01T15:00:00Z");
    expect(fixWeekdays("quarta‑feira, 08/12, às 14:00", now)).toBe(
      "terça-feira, 08/12, às 14:00",
    );
    expect(parseReply("Sexta‑feira às 15h", []).text).toBe(
      "Sexta-feira às 15h",
    );
  });
});

describe("caracteres invisíveis do gpt-oss", () => {
  it("vê a pergunta no fim mesmo com espaço invisível", () => {
    expect(
      parseReply("Gostaria de marcar a avaliação?​\n[[ENCERRAR]]", []).close,
    ).toBe(false);
  });
  it("mantém emojis compostos", () => {
    expect(parseReply("Oi! 👩‍⚕️", []).text).toBe("Oi! 👩‍⚕️");
  });
});

describe("horário só depois de consultar a agenda", () => {
  const clinic = { work_hours_start: "08:00:00", work_hours_end: "20:00:00" };
  it("lê os horários do texto", () => {
    expect(timesIn("Temos 15:00, às 16h ou 9h30. Dura 1h.")).toEqual([
      "15:00",
      "16:00",
      "09:30",
    ]);
  });
  it("aponta horário novo, mas não o já mostrado nem o expediente", () => {
    expect(unverifiedTimes("Que tal terça às 18h?", [], clinic)).toEqual([
      "18:00",
    ]);
    expect(
      unverifiedTimes(
        "Funcionamos das 08:00 às 20:00. Confirmo às 15:00?",
        [{ role: "model", text: "Temos 13:00 ou 15:00." }],
        clinic,
      ),
    ).toEqual([]);
  });
});

describe("remarcar", () => {
  it("reconhece o pedido de remarcar, mas não o de cancelar", () => {
    expect(
      wantsReschedule([{ role: "user", text: "preciso remarcar meu horário" }]),
    ).toBe(true);
    expect(
      wantsReschedule([
        { role: "user", text: "quero cancelar, depois eu remarco" },
      ]),
    ).toBe(false);
  });
});

describe("resposta quebrada: casos reais", () => {
  it("pega a fileira de espaços e deixa passar lista de horários", () => {
    expect(looksBroken("Seu                             ?  ? ?")).toBe(true);
    expect(
      looksBroken(
        "Temos horários disponíveis na sexta-feira: 09:00, 10:00, 12:00, 13:00, 15:00, 16:00, 18:00 ou 19:00. Qual prefere?",
      ),
    ).toBe(false);
  });
});

describe("confirmação pronta de remarcação", () => {
  it("diz que remarcou quando o antigo foi cancelado depois do novo", async () => {
    const { bookingConfirmation } = await import("@/lib/ai/engine");
    expect(
      bookingConfirmation([
        {
          name: "criar_agendamento",
          args: { data_hora: "2026-12-05T09:00" },
          result: {
            ok: true,
            data_hora: "2026-12-05T09:00",
            profissional: "Dra Ana",
          },
        },
        { name: "cancelar_agendamento", args: {}, result: { ok: true } },
      ]),
    ).toContain("remarcado para sábado, 05/12, às 09:00 com Dra Ana");
  });
  it("pega frase solta com espaços e reticências", () => {
    expect(
      looksBroken(
        "Seu concreto conclusão de agendamento foi -      …     ... \\",
      ),
    ).toBe(true);
  });
});

describe("profissional citado pela pessoa", () => {
  it("pega o último profissional que a pessoa citou", () => {
    const names = ["dr Guilherme Gatyssimo", "dra Sandra Belyssima"];
    expect(
      lastProfessionalNamed(names, [
        { role: "user", text: "era com a Sandra" },
        { role: "model", text: "Com a dra Sandra Belyssima?" },
        { role: "user", text: "quero passar pro dr Guilherme" },
      ]),
    ).toBe("dr Guilherme Gatyssimo");
    expect(lastProfessionalNamed(names, [{ role: "user", text: "9h" }])).toBe(
      null,
    );
  });
});

describe("regra de não passar valores", () => {
  it("reconhece a regra", () => {
    expect(
      forbidsPrices(
        "ela nunca deve passar valores sem antes consultar um profissional da clinica.",
      ),
    ).toBe(true);
    expect(forbidsPrices("Não informe preço por mensagem")).toBe(true);
    expect(forbidsPrices("Sempre ofereça a avaliação")).toBe(false);
  });
  it("tira só as frases com valor", () => {
    expect(
      withoutPrices(
        "O valor varia de cliente pra cliente. Por isso indicamos a avaliação. Mas posso te dar uma faixa de preço que pode partir de 1.000 reais até 3.000 reais.",
      ),
    ).toBe(
      "O valor varia de cliente pra cliente. Por isso indicamos a avaliação.",
    );
    expect(
      withoutPrices("A avaliação tem o valor de 100 reais, descontado depois."),
    ).toBe("");
    expect(withoutPrices("Aceitamos Pix, crédito e débito.")).toBe(
      "Aceitamos Pix, crédito e débito.",
    );
  });
});

describe("marcador escrito errado", () => {
  it("não aparece para a pessoa", () => {
    expect(
      parseReply("Qual profissional prefere?\n\n[[ESCOLAR]]", []).text,
    ).toBe("Qual profissional prefere?");
  });
});

describe("motivo do horário pedido não estar livre", () => {
  // Terça a sábado, 08:00 às 20:00 (como a clínica de teste).
  const hours = {
    work_days: [2, 3, 4, 5, 6],
    work_hours_start: "08:00:00",
    work_hours_end: "20:00:00",
    works_on_holidays: false,
  };
  const now = new Date("2026-12-01T21:00:00Z");
  it("explica dia fechado, fora do expediente, passado e ocupado", () => {
    expect(requestedSlotReason("2026-12-07T14:00", hours, "", now)).toBe(
      "A clínica não atende neste dia da semana (segunda-feira, 07/12).",
    );
    expect(requestedSlotReason("2026-12-08T22:00", hours, "", now)).toContain(
      "fora do horário de atendimento (das 08:00 às 20:00)",
    );
    expect(requestedSlotReason("2026-12-25T10:00", hours, "", now)).toContain(
      "feriado",
    );
    expect(requestedSlotReason("2026-12-01T18:30", hours, "", now)).toContain(
      "já passou",
    );
    expect(
      requestedSlotReason("2026-12-03T14:00", hours, "Dr Guilherme", now),
    ).toBe(
      "quinta-feira, 03/12 às 14:00 já está ocupado na agenda de Dr Guilherme.",
    );
  });
  it("só completa quando o horário pedido não está livre", () => {
    expect(
      explainRequestedSlot(
        { horario_pedido: "2026-12-07T14:00", horario_pedido_livre: false },
        {},
        hours,
        now,
      ).motivo_horario_pedido,
    ).toContain("não atende");
    expect(
      explainRequestedSlot(
        { horario_pedido: "2026-12-03T14:00", horario_pedido_livre: true },
        {},
        hours,
        now,
      ).motivo_horario_pedido,
    ).toBeUndefined();
  });
  it("procura a semana seguinte só quando foi pedido um dia só", () => {
    expect(
      nextWeekParams({ data_inicio: "2026-12-07", horario: "14:00" }),
    ).toEqual({
      data_inicio: "2026-12-08",
      data_fim: "2026-12-14",
      horario: "14:00",
    });
    expect(
      nextWeekParams({ data_inicio: "2026-12-07", data_fim: "2026-12-10" }),
    ).toBeNull();
  });
});

describe("dia pedido na mensagem", () => {
  // Terça, 01/12/2026, 18h em Brasília.
  const now = new Date("2026-12-01T21:00:00Z");
  it("entende dia da semana, data, amanhã e hoje", () => {
    expect(requestedDayIn("Segunda às 14h", now)).toBe("2026-12-07");
    expect(requestedDayIn("pode ser terça?", now)).toBe("2026-12-01");
    expect(requestedDayIn("terça que vem às 21h", now)).toBe("2026-12-08");
    expect(requestedDayIn("dia 25/12 às 10h", now)).toBe("2026-12-25");
    expect(requestedDayIn("05/01", now)).toBe("2027-01-05");
    expect(requestedDayIn("amanhã às 9h", now)).toBe("2026-12-02");
    expect(requestedDayIn("depois de amanhã", now)).toBe("2026-12-03");
  });
  it("não chuta quando há mais de um dia ou nenhum", () => {
    expect(requestedDayIn("terça ou quarta", now)).toBeNull();
    expect(requestedDayIn("às 14h", now)).toBeNull();
  });
  it("mostra só os horários mais perto do pedido", () => {
    const free = [
      "2026-12-08T08:00",
      "2026-12-08T13:00",
      "2026-12-08T15:00",
      "2026-12-09T14:00",
      "2026-12-12T14:00",
      "2026-12-08T19:00",
    ].map((data_hora) => ({ data_hora }));
    expect(
      nearestSlots(free, "2026-12-07T14:00").map((s) => s.data_hora),
    ).toEqual([
      "2026-12-08T08:00",
      "2026-12-08T13:00",
      "2026-12-08T15:00",
      "2026-12-08T19:00",
    ]);
    // No mesmo dia, as horas mais perto vêm antes das mais longe.
    expect(
      nearestSlots(free, "2026-12-08T14:00", 2).map((s) => s.data_hora),
    ).toEqual(["2026-12-08T13:00", "2026-12-08T15:00"]);
  });
});
