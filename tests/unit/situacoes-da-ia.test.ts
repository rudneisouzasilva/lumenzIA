import { describe, expect, it } from "vitest";

import { brasiliaToUtc } from "@/lib/ai/agenda";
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
