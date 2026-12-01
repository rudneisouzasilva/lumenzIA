import { describe, expect, it } from "vitest";

import {
  hasMedia,
  instagramText,
  phoneFromAttachments,
  phonesInText,
  phoneToSave,
} from "@/lib/instagram/message-text";
import { isTextLike, messageText } from "@/lib/whatsapp/message-text";
import { nullableOptionals, parseArgs } from "@/lib/ai/provider";
import { OFF_TOPIC_REPLY, parseReply } from "@/lib/ai/prompt";

describe("telefone mandado pelo Direct do Instagram", () => {
  it("acha o número no texto que a pessoa digitou", () => {
    expect(phonesInText("Guilherme Marques da Silva 43996719900")).toEqual([
      "5543996719900",
    ]);
    expect(phonesInText("(43) 996719900")).toEqual(["5543996719900"]);
    expect(phonesInText("+1 305 555 1234")).toEqual(["13055551234"]);
    expect(phonesInText("Pode ser então às 14:30 do dia 04/12/2026")).toEqual(
      [],
    );
  });

  it("lê o número do cartão automático, em qualquer formato", () => {
    const cards = [
      { type: "template", payload: { title: "(43) 99671-9900" } },
      { type: "fallback", payload: { url: "tel:+5543996719900" } },
      {
        type: "template",
        payload: {
          buttons: [
            { url: "https://wa.me/5543996719900" },
            { url: "tel:43996719900" },
          ],
        },
      },
      {
        type: "fallback",
        payload: {
          url: "https://api.whatsapp.com/send?phone=5543996719900",
        },
      },
    ];
    for (const card of cards) {
      expect(phoneFromAttachments({ attachments: [card] })).toBe(
        "5543996719900",
      );
    }
  });

  it("o cartão vira texto para a IA, sem 'Anexo'", () => {
    const card = {
      attachments: [
        { type: "template", payload: { title: "(43) 99671-9900" } },
      ],
    };
    expect(instagramText(card)).toBe(
      "📞 Número de telefone: +55 (43) 99671-9900",
    );
    expect(hasMedia(card)).toBe(false);
  });

  it("com texto junto, fica só o texto", () => {
    expect(
      instagramText({
        text: "Guilherme Marques da Silva 43996719900",
        attachments: [
          { type: "template", payload: { title: "(43) 99671-9900" } },
        ],
      }),
    ).toBe("Guilherme Marques da Silva 43996719900");
  });

  it("foto continua foto (e os números do link não são telefone)", () => {
    const photo = {
      attachments: [
        {
          type: "image",
          payload: { url: "https://cdn.instagram.com/v/123456789012/foto.jpg" },
        },
      ],
    };
    expect(instagramText(photo)).toBe("📷 Foto");
    expect(hasMedia(photo)).toBe(true);
    expect(phoneFromAttachments(photo)).toBeNull();
    expect(
      phoneFromAttachments({
        attachments: [
          {
            type: "fallback",
            payload: { url: "https://site.com/post/43996719900" },
          },
        ],
      }),
    ).toBeNull();
  });

  it("anexo desconhecido sem número vira 'Anexo'", () => {
    expect(instagramText({ attachments: [{ type: "fallback" }] })).toBe(
      "Anexo",
    );
  });
});

describe("contato compartilhado no WhatsApp", () => {
  it("vira nome e número, e a IA lê como texto", () => {
    const msg = {
      type: "contacts",
      contacts: [
        {
          name: { formatted_name: "Maria Souza" },
          phones: [{ phone: "+55 43 99671-9900", wa_id: "5543996719900" }],
        },
      ],
    };
    expect(messageText(msg)).toBe(
      "👤 Contato: Maria Souza: +55 (43) 99671-9900",
    );
    expect(isTextLike(msg)).toBe(true);
  });

  it("número da agenda sem código do país conta como Brasil", () => {
    const msg = {
      type: "contacts",
      contacts: [
        {
          name: { formatted_name: "João" },
          phones: [{ phone: "(43) 3333-4444" }],
        },
      ],
    };
    expect(messageText(msg)).toBe("👤 Contato: João: +55 (43) 3333-4444");
  });

  it("contato sem número segue como rótulo e não vai para a IA", () => {
    const msg = { type: "contacts", contacts: [{}] };
    expect(messageText(msg)).toBe("👤 Contato");
    expect(isTextLike(msg)).toBe(false);
  });
});

describe("assistente fora do assunto da clínica", () => {
  it("resposta com código vira a frase de volta ao assunto", () => {
    const r = parseReply(
      '```python\n# Soma de 2026 + 2026\nresultado = 2026 + 2026\nprint("O resultado é:", resultado)\n```',
      [],
    );
    expect(r.text).toBe(OFF_TOPIC_REPLY);
  });

  it("título de Markdown some, o texto fica", () => {
    expect(parseReply("# Horários\nAbrimos às 9h.", []).text).toBe(
      "Horários\nAbrimos às 9h.",
    );
  });
});

describe("WhatsApp mandado no Direct vai para o contato", () => {
  const asked =
    "Para confirmar, informe seu nome completo e o telefone com DDD.";

  it("guarda o número que responde ao pedido", () => {
    expect(
      phoneToSave("Guilherme Marques da Silva 43996719900", null, asked),
    ).toBe("5543996719900");
    expect(phoneToSave("(43) 3333-4444", null, asked)).toBe("554333334444");
    expect(phoneToSave("+1 305 555 1234", null, asked)).toBe("13055551234");
  });

  it("o cartão do Instagram vale sempre", () => {
    expect(phoneToSave("", "5543996719900", null)).toBe("5543996719900");
  });

  it("sem pedido de telefone, CPF ou vários números: não guarda", () => {
    expect(phoneToSave("43996719900", null, "Qual procedimento?")).toBeNull();
    expect(phoneToSave("43996719900", null, null)).toBeNull();
    expect(phoneToSave("123.456.789-09", null, asked)).toBeNull();
    expect(phoneToSave("12345678909", null, asked)).toBeNull();
    expect(phoneToSave("43996719900 ou 43988887777", null, asked)).toBeNull();
  });
});

describe("chamada de ferramenta com campo vazio (null)", () => {
  it("campos opcionais aceitam null; os obrigatórios não", () => {
    const schema = nullableOptionals({
      type: "object",
      properties: {
        telefone: { type: "string" },
        agendamento_id: { type: "string" },
      },
      required: ["agendamento_id"],
    }) as { properties: Record<string, { type: unknown }> };
    expect(schema.properties.telefone.type).toEqual(["string", "null"]);
    expect(schema.properties.agendamento_id.type).toBe("string");
  });

  it("null nos argumentos é o mesmo que não mandar o campo", () => {
    expect(parseArgs('{"telefone": null, "profissional": "Ana"}')).toEqual({
      profissional: "Ana",
    });
  });
});
