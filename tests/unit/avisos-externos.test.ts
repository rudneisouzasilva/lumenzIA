import { createHmac } from "node:crypto";

import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Avisos que chegam de fora (Meta e Mercado Pago) e chamadas das tarefas automáticas: quem não
 * tem a chave certa é recusado e nada é processado. Nada aqui fala com a internet ou com o banco.
 */

const handled = vi.hoisted(() => ({
  whatsapp: vi.fn(),
  instagram: vi.fn(),
  alerts: vi.fn(),
  clinicSecret: null as string | null,
}));

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  // Fora de uma requisição de verdade, o after() do Next não existe: roda na hora.
  after: (fn: () => unknown) => void fn(),
}));
vi.mock("@/lib/alerts", () => ({ alertAdmins: handled.alerts }));
vi.mock("@/lib/whatsapp/inbound", () => ({
  handleWhatsappEvent: handled.whatsapp,
}));
vi.mock("@/lib/whatsapp/templates", () => ({ applyTemplateStatus: vi.fn() }));
vi.mock("@/lib/instagram/inbound", () => ({
  handleInstagramEvent: handled.instagram,
}));
// Clínica ligada pelo app dela: conta 111, número 222, chave guardada no cofre.
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: (_col: string, waba: string) => ({
          limit: async () => ({
            data:
              waba === "111"
                ? [{ id: "clinica-b", whatsapp_phone_number_id: "222" }]
                : [],
          }),
        }),
      }),
    }),
    rpc: async () => ({ data: handled.clinicSecret }),
  }),
}));

const { POST: whatsappPost, GET: whatsappGet } =
  await import("@/app/api/webhooks/whatsapp/route");
const { POST: instagramPost } =
  await import("@/app/api/webhooks/instagram/route");
const { POST: mercadopagoPost } =
  await import("@/app/api/webhooks/mercadopago/route");
const { cronRoute } = await import("@/lib/jobs/cron");
const { isValidSignature } = await import("@/lib/whatsapp/client");
const googleOauth = await import("@/lib/google/oauth");
const instagramOauth = await import("@/lib/instagram/oauth");

const META_SECRET = "segredo-app-meta";
const sign = (body: string, key: string) =>
  `sha256=${createHmac("sha256", key).update(body).digest("hex")}`;

function post(url: string, body: string, headers: Record<string, string> = {}) {
  return new NextRequest(url, { method: "POST", body, headers });
}

const waEvent = (waba = "999", phone = "888") =>
  JSON.stringify({
    object: "whatsapp_business_account",
    entry: [
      {
        id: waba,
        changes: [{ value: { metadata: { phone_number_id: phone } } }],
      },
    ],
  });

beforeEach(() => {
  vi.clearAllMocks();
  handled.clinicSecret = null;
});
afterEach(() => vi.unstubAllEnvs());

describe("WhatsApp", () => {
  beforeEach(() => vi.stubEnv("META_APP_SECRET", META_SECRET));

  it("aceita aviso assinado pela Meta e processa a mensagem", async () => {
    const body = waEvent();
    const res = await whatsappPost(
      post("http://x/api/webhooks/whatsapp", body, {
        "x-hub-signature-256": sign(body, META_SECRET),
      }),
    );
    expect(res.status).toBe(200);
    expect(handled.whatsapp).toHaveBeenCalledOnce();
  });

  it("recusa aviso sem assinatura, com assinatura falsa ou com o texto alterado", async () => {
    const body = waEvent();
    for (const signature of [
      undefined,
      sign(body, "chave-errada"),
      sign(body.replace("888", "777"), META_SECRET),
    ]) {
      const res = await whatsappPost(
        post(
          "http://x/api/webhooks/whatsapp",
          body,
          signature ? { "x-hub-signature-256": signature } : {},
        ),
      );
      expect(res.status).toBe(401);
    }
    expect(handled.whatsapp).not.toHaveBeenCalled();
    expect(handled.alerts).toHaveBeenCalled();
  });

  it("em produção, sem chave configurada, recusa tudo", async () => {
    vi.stubEnv("META_APP_SECRET", "");
    vi.stubEnv("VERCEL_ENV", "production");
    const body = waEvent();
    const res = await whatsappPost(
      post("http://x/api/webhooks/whatsapp", body),
    );
    expect(res.status).toBe(401);
    expect(handled.whatsapp).not.toHaveBeenCalled();
  });

  it("clínica com app próprio: a chave dela vale só para a conta e o número dela", async () => {
    handled.clinicSecret = "chave-da-clinica-b";
    const dela = waEvent("111", "222");
    const ok = await whatsappPost(
      post("http://x/api/webhooks/whatsapp", dela, {
        "x-hub-signature-256": sign(dela, "chave-da-clinica-b"),
      }),
    );
    expect(ok.status).toBe(200);

    // Mesma chave tentando falar por outro número: recusado.
    const outroNumero = waEvent("111", "333");
    const bad = await whatsappPost(
      post("http://x/api/webhooks/whatsapp", outroNumero, {
        "x-hub-signature-256": sign(outroNumero, "chave-da-clinica-b"),
      }),
    );
    expect(bad.status).toBe(401);
    expect(handled.whatsapp).toHaveBeenCalledOnce();
  });

  it("confirmação do endereço só com o token certo", async () => {
    vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "token-certo");
    const ok = whatsappGet(
      new NextRequest(
        "http://x/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=token-certo&hub.challenge=42",
      ),
    );
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("42");
    const bad = whatsappGet(
      new NextRequest(
        "http://x/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=chute&hub.challenge=42",
      ),
    );
    expect(bad.status).toBe(403);
  });

  it("a conferência da assinatura não aceita cabeçalho vazio nem de outro tamanho", () => {
    expect(isValidSignature("{}", null, META_SECRET)).toBe(false);
    expect(isValidSignature("{}", "", META_SECRET)).toBe(false);
    expect(isValidSignature("{}", "sha256=abc", META_SECRET)).toBe(false);
    expect(isValidSignature("{}", sign("{}", META_SECRET), META_SECRET)).toBe(
      true,
    );
  });
});

describe("Instagram", () => {
  const body = JSON.stringify({ object: "instagram", entry: [] });

  it("aceita a chave do Instagram ou a do app da Meta", async () => {
    vi.stubEnv("INSTAGRAM_APP_SECRET", "segredo-ig");
    vi.stubEnv("META_APP_SECRET", META_SECRET);
    for (const key of ["segredo-ig", META_SECRET]) {
      const res = await instagramPost(
        post("http://x/api/webhooks/instagram", body, {
          "x-hub-signature-256": sign(body, key),
        }),
      );
      expect(res.status).toBe(200);
    }
    expect(handled.instagram).toHaveBeenCalledTimes(2);
  });

  it("recusa assinatura falsa", async () => {
    vi.stubEnv("INSTAGRAM_APP_SECRET", "segredo-ig");
    const res = await instagramPost(
      post("http://x/api/webhooks/instagram", body, {
        "x-hub-signature-256": sign(body, "chave-errada"),
      }),
    );
    expect(res.status).toBe(401);
    expect(handled.instagram).not.toHaveBeenCalled();
  });

  it("em produção, sem chave configurada, recusa tudo", async () => {
    vi.stubEnv("INSTAGRAM_APP_SECRET", "");
    vi.stubEnv("META_APP_SECRET", "");
    vi.stubEnv("VERCEL_ENV", "production");
    const res = await instagramPost(
      post("http://x/api/webhooks/instagram", body),
    );
    expect(res.status).toBe(401);
    expect(handled.instagram).not.toHaveBeenCalled();
  });
});

describe("Mercado Pago", () => {
  const body = JSON.stringify({
    type: "subscription_authorized_payment",
    data: { id: "123" },
  });

  beforeEach(() => {
    vi.stubEnv("PAYMENT_MODE", "mercadopago");
    vi.stubEnv("MP_ACCESS_TOKEN", "token");
  });

  it("recusa aviso com assinatura falsa, sem tocar em nada", async () => {
    vi.stubEnv("MP_WEBHOOK_SECRET", "segredo-mp");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const v1 = createHmac("sha256", "chave-errada")
      .update("id:123;request-id:r1;ts:1;")
      .digest("hex");
    const res = await mercadopagoPost(
      post("http://x/api/webhooks/mercadopago?data.id=123", body, {
        "x-signature": `ts=1,v1=${v1}`,
        "x-request-id": "r1",
      }),
    );
    expect(res.status).toBe(401);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("em produção, sem chave configurada, recusa e avisa a equipe", async () => {
    vi.stubEnv("MP_WEBHOOK_SECRET", "");
    vi.stubEnv("VERCEL_ENV", "production");
    const res = await mercadopagoPost(
      post("http://x/api/webhooks/mercadopago", body),
    );
    expect(res.status).toBe(401);
    expect(handled.alerts).toHaveBeenCalled();
  });

  it("com cobrança simulada, o endereço nem existe", async () => {
    vi.stubEnv("PAYMENT_MODE", "mock");
    const res = await mercadopagoPost(
      post("http://x/api/webhooks/mercadopago", body),
    );
    expect(res.status).toBe(404);
  });
});

describe("tarefas automáticas", () => {
  it("só rodam com a senha certa; sem senha configurada, nunca", async () => {
    const job = vi.fn(async () => ({}));
    const handler = cronRoute("teste", job);
    const call = (auth?: string) =>
      handler(
        new NextRequest("http://x/api/cron/teste", {
          method: "POST",
          headers: auth ? { authorization: auth } : {},
        }),
      );

    vi.stubEnv("CRON_SECRET", "senha-cron");
    expect(call().status).toBe(401);
    expect(call("Bearer chute").status).toBe(401);
    expect(call("senha-cron").status).toBe(401);
    expect(job).not.toHaveBeenCalled();
    expect(call("Bearer senha-cron").status).toBe(202);
    expect(job).toHaveBeenCalledOnce();

    vi.stubEnv("CRON_SECRET", "");
    expect(call("Bearer ").status).toBe(401);
    expect(job).toHaveBeenCalledOnce();
  });
});

describe("conexão do Google e do Instagram (state do OAuth)", () => {
  beforeEach(() => {
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "segredo-google");
    vi.stubEnv("INSTAGRAM_APP_SECRET", "segredo-ig");
  });

  for (const [name, oauth] of [
    ["Google", googleOauth],
    ["Instagram", instagramOauth],
  ] as const) {
    it(`${name}: devolve a clínica certa e recusa retorno trocado ou forjado`, () => {
      const state = oauth.createState("clinica-a", "pessoa-1");
      expect(oauth.readState(state, state)).toEqual({
        clinicId: "clinica-a",
        userId: "pessoa-1",
      });
      // Sem o cookie de quem começou, ou com o cookie de outra conexão.
      expect(oauth.readState(state, undefined)).toBeNull();
      expect(
        oauth.readState(state, oauth.createState("clinica-a", "pessoa-1")),
      ).toBeNull();
      // Trocar a clínica no meio do caminho quebra a assinatura.
      const forged = state.replace("clinica-a", "clinica-b");
      expect(oauth.readState(forged, forged)).toBeNull();
    });
  }
});
