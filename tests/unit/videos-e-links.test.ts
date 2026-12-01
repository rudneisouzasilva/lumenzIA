import { describe, expect, it } from "vitest";

import {
  allowedUrls,
  buildSystemPrompt,
  keepOnlyAllowedLinks,
  parseReply,
  type AssistantContext,
} from "@/lib/ai/prompt";
import { listSchemas } from "@/lib/painel/validation";

const media = (id: string, kind = "foto", album = "") =>
  ({
    id,
    kind,
    album,
    description: id,
    storage_path: id,
  }) as AssistantContext["images"][number];

const ctx = (over: Partial<AssistantContext> = {}): AssistantContext => ({
  clinic: {
    name: "Clínica Teste",
    assistant_name: "Lia",
    tone: "acolhedor",
    business_info: "Site: https://clinicateste.com.br.",
    past_conversations: "",
    behavior_rules: "",
    work_days: [1, 2, 3, 4, 5],
    work_hours_start: null,
    work_hours_end: null,
    works_on_holidays: false,
    extra_closed_dates: "",
    require_evaluation: false,
    evaluation_validity_days: null,
    booking_fields: null,
    google_review_url: "https://g.page/r/abc123/review",
  },
  faqs: [
    {
      question: "Tem estacionamento?",
      answer: "Sim, veja https://maps.app.goo.gl/xyz",
    },
  ],
  questions: [],
  images: [
    media("f1"),
    media("v1", "video"),
    media("f2", "foto", "Botox"),
    media("f3", "foto", "Botox"),
  ],
  links: [
    {
      name: "Reels do botox",
      url: "https://www.instagram.com/reel/ABC123/?igsh=xyz",
      description: "quando perguntarem do resultado do botox",
    },
  ],
  services: [],
  professionals: [],
  ...over,
});

describe("vídeos que a assistente envia", () => {
  const images = ctx().images;

  it("[[VIDEO:N]] manda o vídeo, sozinho", () => {
    const r = parseReply("Olha esse vídeo! [[VIDEO:2]]", images);
    expect(r.images.map((i) => i.id)).toEqual(["v1"]);
    expect(r.text).toBe("Olha esse vídeo!");
  });

  it("marcador do tipo errado não manda nada (FOTO num vídeo, VIDEO numa foto)", () => {
    expect(parseReply("[[FOTO:2]]", images).images).toEqual([]);
    expect(parseReply("[[VIDEO:1]]", images).images).toEqual([]);
  });

  it("aceita VÍDEO com acento e tira o marcador pela metade", () => {
    expect(
      parseReply("Veja [[VÍDEO:2]]", images).images.map((i) => i.id),
    ).toEqual(["v1"]);
    expect(parseReply("Veja [[VIDEO:2", images).text).toBe("Veja");
  });

  it("uma mídia por resposta: vale o primeiro marcador", () => {
    const r = parseReply("[[VIDEO:2]]\n[[FOTO:3]]", images);
    expect(r.images.map((i) => i.id)).toEqual(["v1"]);
    expect(
      parseReply("[[FOTO:3]] [[VIDEO:2]]", images).images.map((i) => i.id),
    ).toEqual(["f2", "f3"]);
  });

  it("o prompt lista fotos e vídeos separados, com o mesmo número do marcador", () => {
    const prompt = buildSystemPrompt(ctx(), {
      agendaEnabled: false,
      sentImageIds: ["v1"],
    });
    expect(prompt).toContain("- FOTO 1: f1");
    expect(prompt).toContain("- VÍDEO 2: v1");
    expect(prompt).toContain('ÁLBUM "Botox"');
    expect(prompt).not.toContain("FOTO 2:");
    expect(prompt).toMatch(/JÁ ENVIADOS NESTA CONVERSA[^\n]*VÍDEO 2/);
  });

  it("sem vídeos, o prompt não fala de vídeo", () => {
    const prompt = buildSystemPrompt(ctx({ images: [media("f1")] }), {
      agendaEnabled: false,
    });
    expect(prompt).not.toContain("VÍDEOS DISPONÍVEIS");
  });
});

describe("links que a assistente envia", () => {
  const allowed = allowedUrls(ctx());

  it("conhece os links cadastrados, o do Google e os escritos pela clínica", () => {
    expect(allowed).toEqual(
      expect.arrayContaining([
        "https://www.instagram.com/reel/ABC123/?igsh=xyz",
        "https://g.page/r/abc123/review",
        "https://clinicateste.com.br",
        "https://maps.app.goo.gl/xyz",
      ]),
    );
    const prompt = buildSystemPrompt(ctx(), { agendaEnabled: false });
    expect(prompt).toContain("LINKS QUE VOCÊ PODE ENVIAR");
    expect(prompt).toContain(
      "Reels do botox (enviar: quando perguntarem do resultado do botox): https://www.instagram.com/reel/ABC123/?igsh=xyz",
    );
    expect(prompt).toContain("Avaliação da clínica no Google");
  });

  it("link permitido passa igual, mesmo com ponto final colado", () => {
    const text = "Deixe sua avaliação: https://g.page/r/abc123/review.";
    expect(parseReply(text, [], allowed).text).toBe(text);
  });

  it("link inventado é apagado", () => {
    const r = keepOnlyAllowedLinks(
      "Veja nosso site: https://clinica-falsa.com",
      allowed,
    );
    expect(r.removed).toEqual(["https://clinica-falsa.com"]);
    expect(r.text).toBe("Veja nosso site.");
    expect(parseReply("Veja (https://bit.ly/x) aqui", [], allowed).text).toBe(
      "Veja aqui",
    );
  });

  it("reels sem o ?igsh volta para o link cadastrado", () => {
    const r = keepOnlyAllowedLinks(
      "Olha: https://instagram.com/reel/ABC123",
      allowed,
    );
    expect(r.text).toBe(
      "Olha: https://www.instagram.com/reel/ABC123/?igsh=xyz",
    );
    expect(r.removed).toEqual([]);
  });

  it("sem lista de links, nada é conferido (compatível com o que já existia)", () => {
    expect(parseReply("https://qualquer.com", []).text).toBe(
      "https://qualquer.com",
    );
  });

  it("cadastro do link: completa https e recusa texto que não é link", () => {
    const schema = listSchemas.clinic_links;
    expect(
      schema.parse({ name: "Site", url: "g.page/r/abc", description: "" }).url,
    ).toBe("https://g.page/r/abc");
    expect(
      schema.parse({ name: "Site", url: "http://x.com/a", description: "" })
        .url,
    ).toBe("https://x.com/a");
    expect(
      schema.safeParse({ name: "Site", url: "meu site", description: "" })
        .success,
    ).toBe(false);
  });
});

describe("assunto da assistente", () => {
  it("as instruções mandam falar só da clínica", () => {
    const prompt = buildSystemPrompt(ctx(), { agendaEnabled: false });
    expect(prompt).toContain("Fale SOMENTE sobre a clínica");
    expect(prompt).toContain("conselhos pessoais ou amorosos");
  });
});
