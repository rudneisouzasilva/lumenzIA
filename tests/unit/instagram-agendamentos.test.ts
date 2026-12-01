import { describe, expect, it } from "vitest";

import { forOther, otherPersonBlock, sameAppointmentId } from "@/lib/ai/engine";

describe("agendamento para outra pessoa", () => {
  const live = {
    kind: "live" as const,
    integration: {} as never,
    contactPhone: "5543996719900",
    contactId: "c1",
    conversationId: 1,
  };

  it("sem o WhatsApp de quem vai ser atendido, a IA pergunta", () => {
    const r = otherPersonBlock(live, "criar_agendamento", {
      para_outra_pessoa: true,
      nome_paciente: "Regiane de Souza Silva",
    });
    expect(r?.motivo).toBe("telefone_de_quem_sera_atendido");
  });

  it("com o número dela, segue", () => {
    expect(
      otherPersonBlock(live, "criar_agendamento", {
        para_outra_pessoa: true,
        telefone: "43988887777",
      }),
    ).toBeNull();
  });

  it("no número de quem conversa, se a pessoa pedir", () => {
    const args: Record<string, unknown> = {
      para_outra_pessoa: true,
      usar_meu_numero: true,
    };
    expect(otherPersonBlock(live, "criar_agendamento", args)).toBeNull();
    expect(args.telefone).toBe("5543996719900");
    expect(forOther(args)).toBe(true);
  });

  it("no Instagram sem o número de quem conversa, pede o número", () => {
    const r = otherPersonBlock(
      { ...live, contactPhone: null },
      "criar_agendamento",
      { para_outra_pessoa: true, usar_meu_numero: true },
    );
    expect(r?.erro).toMatch(/WhatsApp de quem está conversando/);
  });

  it("para a própria pessoa, nada muda", () => {
    expect(otherPersonBlock(live, "criar_agendamento", {})).toBeNull();
  });
});

describe("agendamento marcado por este perfil", () => {
  it("id do Google (agenda::evento) bate com o id curto ou completo", () => {
    expect(sameAppointmentId("cal@group::ev123", "ev123")).toBe(true);
    expect(sameAppointmentId("cal@group::ev123", "cal@group::ev123")).toBe(
      true,
    );
    expect(sameAppointmentId("cal@group::ev123", "ev999")).toBe(false);
    expect(sameAppointmentId("cal@group::ev123", "")).toBe(false);
  });
});
