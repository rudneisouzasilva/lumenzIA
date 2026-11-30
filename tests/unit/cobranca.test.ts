import { createHmac } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

import { isSubscriptionActive } from "@/lib/billing/active";
import { getPaymentMode } from "@/lib/billing/config";
import {
  cardErrorMessage,
  isValidWebhookSignature,
  MpError,
} from "@/lib/billing/mercadopago";
import {
  findRecentPending,
  findScheduledResume,
  isInGracePeriod,
  pickActiveSubscription,
  type SubscriptionRow,
} from "@/lib/billing/subscription";
import { parseReais } from "@/lib/money";

const NOW = Date.parse("2026-12-01T12:00:00Z");
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

function sub(partial: Partial<SubscriptionRow>): SubscriptionRow {
  return {
    id: "s1",
    status: "authorized",
    is_grant: false,
    current_period_end: null,
    grace_until: null,
    created_at: iso(NOW - 40 * DAY),
    plans: null,
    ...partial,
  } as SubscriptionRow;
}

afterEach(() => vi.unstubAllEnvs());

describe("acesso pela assinatura", () => {
  it("vale até o fim do período pago, mesmo cancelada", () => {
    expect(
      isSubscriptionActive(
        { current_period_end: iso(NOW + DAY), grace_until: null },
        NOW,
      ),
    ).toBe(true);
    expect(
      isSubscriptionActive(
        { current_period_end: iso(NOW - 1), grace_until: null },
        NOW,
      ),
    ).toBe(false);
  });

  it("vale durante a tolerância depois de uma cobrança recusada, e acaba com ela", () => {
    const s = {
      current_period_end: iso(NOW - DAY),
      grace_until: iso(NOW + DAY),
    };
    expect(isSubscriptionActive(s, NOW)).toBe(true);
    expect(isInGracePeriod(s, NOW)).toBe(true);
    expect(isSubscriptionActive(s, NOW + 2 * DAY)).toBe(false);
  });

  it("sem data nenhuma não dá acesso", () => {
    expect(
      isSubscriptionActive(
        { current_period_end: null, grace_until: null },
        NOW,
      ),
    ).toBe(false);
  });

  it("período ainda pago não conta como tolerância", () => {
    expect(
      isInGracePeriod(
        { current_period_end: iso(NOW + DAY), grace_until: iso(NOW + 2 * DAY) },
        NOW,
      ),
    ).toBe(false);
  });

  it("entre várias assinaturas, escolhe a que vale por mais tempo e ignora as vencidas", () => {
    vi.useFakeTimers({ now: NOW });
    try {
      const vencida = sub({ id: "a", current_period_end: iso(NOW - DAY) });
      const curta = sub({ id: "b", current_period_end: iso(NOW + 5 * DAY) });
      const longa = sub({ id: "c", current_period_end: iso(NOW + 20 * DAY) });
      expect(pickActiveSubscription([vencida, curta, longa])?.id).toBe("c");
      expect(pickActiveSubscription([vencida])).toBeNull();
      expect(pickActiveSubscription([])).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("acha a renovação agendada de quem voltou a assinar (e não confunde com a atual ou cortesia)", () => {
    const atual = sub({ id: "atual", current_period_end: iso(NOW + DAY) });
    const cortesia = sub({ id: "gratis", is_grant: true });
    const agendada = sub({ id: "nova" });
    expect(findScheduledResume([atual, cortesia, agendada], "atual")?.id).toBe(
      "nova",
    );
    expect(findScheduledResume([atual, cortesia], "atual")).toBeUndefined();
  });

  it("pagamento pendente só conta nas primeiras 24 horas", () => {
    const pendente = sub({
      status: "pending",
      created_at: iso(NOW - 3600_000),
    });
    const velha = sub({ status: "pending", created_at: iso(NOW - 2 * DAY) });
    expect(findRecentPending([pendente], NOW)).toBe(pendente);
    expect(findRecentPending([velha], NOW)).toBeUndefined();
  });
});

describe("modo de cobrança", () => {
  it("o padrão é simulado fora de produção", () => {
    vi.stubEnv("PAYMENT_MODE", undefined);
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(getPaymentMode()).toBe("mock");
  });

  it("em produção, cobrança simulada é recusada", () => {
    vi.stubEnv("PAYMENT_MODE", "mock");
    vi.stubEnv("VERCEL_ENV", "production");
    expect(() => getPaymentMode()).toThrow(/produção/);
  });

  it("Mercado Pago sem chave de acesso é recusado", () => {
    vi.stubEnv("PAYMENT_MODE", "mercadopago");
    vi.stubEnv("MP_ACCESS_TOKEN", "");
    expect(() => getPaymentMode()).toThrow(/MP_ACCESS_TOKEN/);
  });

  it("valor desconhecido é recusado", () => {
    vi.stubEnv("PAYMENT_MODE", "gratis");
    expect(() => getPaymentMode()).toThrow();
  });
});

describe("assinatura dos avisos do Mercado Pago", () => {
  const secret = "segredo-do-painel-mp";
  const sign = (manifest: string, key = secret) =>
    createHmac("sha256", key).update(manifest).digest("hex");

  it("aceita o aviso assinado com a chave certa", () => {
    const v1 = sign("id:abc123;request-id:req-1;ts:1700000000;");
    expect(
      isValidWebhookSignature({
        secret,
        signature: `ts=1700000000,v1=${v1}`,
        requestId: "req-1",
        dataId: "ABC123",
      }),
    ).toBe(true);
  });

  it("recusa assinatura feita com outra chave", () => {
    const v1 = sign("id:abc123;request-id:req-1;ts:1700000000;", "chave-falsa");
    expect(
      isValidWebhookSignature({
        secret,
        signature: `ts=1700000000,v1=${v1}`,
        requestId: "req-1",
        dataId: "abc123",
      }),
    ).toBe(false);
  });

  it("recusa a assinatura de um aviso reaproveitada em outro pagamento", () => {
    const v1 = sign("id:abc123;request-id:req-1;ts:1700000000;");
    expect(
      isValidWebhookSignature({
        secret,
        signature: `ts=1700000000,v1=${v1}`,
        requestId: "req-1",
        dataId: "outro-pagamento",
      }),
    ).toBe(false);
  });

  it("recusa aviso sem assinatura ou com assinatura incompleta", () => {
    const base = { secret, requestId: "r", dataId: "1" };
    expect(isValidWebhookSignature({ ...base, signature: null })).toBe(false);
    expect(isValidWebhookSignature({ ...base, signature: "ts=1" })).toBe(false);
    expect(isValidWebhookSignature({ ...base, signature: "v1=abc" })).toBe(
      false,
    );
    expect(isValidWebhookSignature({ ...base, signature: "lixo" })).toBe(false);
  });
});

describe("mensagens e valores", () => {
  it("recusa do cartão (4xx) vira mensagem de cartão; falha do Mercado Pago, outra", () => {
    expect(cardErrorMessage(new MpError(400, '{"cause":"card"}'))).toMatch(
      /cartão foi recusado/,
    );
    expect(cardErrorMessage(new MpError(500, "erro"))).toMatch(/não respondeu/);
    expect(cardErrorMessage(new Error("rede"))).toMatch(/não respondeu/);
  });

  it("lê valores em reais nos formatos que a pessoa digita", () => {
    expect(parseReais("197")).toBe(19700);
    expect(parseReais("197,5")).toBe(19750);
    expect(parseReais("R$ 1.297,90")).toBe(129790);
    expect(parseReais("197.90")).toBe(19790);
    expect(parseReais("1.297")).toBe(129700);
    expect(parseReais("abc")).toBeNull();
    expect(parseReais("")).toBeNull();
    expect(parseReais("-10")).toBeNull();
  });
});
