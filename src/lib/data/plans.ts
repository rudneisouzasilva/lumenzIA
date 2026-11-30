import { cacheLife, cacheTag } from "next/cache";
import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/supabase/database.types";
import {
  isSupabaseConfigured,
  supabasePublishableKey,
  supabaseUrl,
} from "@/lib/supabase/env";

export type Plan = {
  code: string;
  name: string;
  description: string;
  priceCents: number;
  messageQuota: number;
  features: string[];
  highlight: boolean;
};

/** Os mesmos planos do Supabase, usados enquanto ele não está ligado (a linha da cota entra em withQuota). */
const fallbackPlans: Plan[] = (
  [
    {
      code: "plano-500",
      name: "Essencial",
      description:
        "Ideal para começar: uma assistente no WhatsApp e no Instagram da sua clínica, configurada por você.",
      priceCents: 19700,
      messageQuota: 500,
      features: [
        "Atendimento no WhatsApp e no Instagram 24 horas",
        "Respostas com base nas suas perguntas frequentes",
        "Envio das fotos que você aprovar",
        "Perguntas de qualificação definidas por você",
        "Histórico de conversas no painel",
      ],
      highlight: false,
    },
    {
      code: "plano-1500",
      name: "Avançado",
      description: "Para clínicas com volume maior de atendimento.",
      priceCents: 39700,
      messageQuota: 1500,
      features: [
        "Tudo do Essencial",
        "Aprende com conversas reais da sua clínica",
        "Agenda integrada com lembrete automático",
      ],
      highlight: true,
    },
    {
      code: "plano-3000",
      name: "Premium",
      description:
        "Para quem atende um volume alto de pacientes todos os meses.",
      priceCents: 69700,
      messageQuota: 3000,
      features: ["Tudo do Avançado", "Prioridade no suporte"],
      highlight: false,
    },
  ] satisfies Plan[]
).map(withQuota);

/**
 * A primeira vantagem de cada plano é sempre a cota atual ("Até 1.500 mensagens da IA por mês"),
 * montada a partir de message_quota. Assim, mudar a cota no /admin/planos nunca deixa o texto
 * desatualizado; linhas antigas com a cota escrita à mão são descartadas.
 */
function withQuota(plan: Plan): Plan {
  return {
    ...plan,
    features: [
      `Até ${plan.messageQuota.toLocaleString("pt-BR")} mensagens da IA por mês`,
      ...plan.features.filter((f) => !/^Até [\d.]+ mensagens/i.test(f)),
    ],
  };
}

/** Etiqueta do cache dos planos: o /admin/planos a renova ao salvar um preço. */
export const PLANS_CACHE_TAG = "plans";

/** Planos ativos, em ordem. Lidos do Supabase (tabela pública) e guardados em cache por horas. */
export async function getPlans(): Promise<Plan[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(PLANS_CACHE_TAG);

  if (!isSupabaseConfigured) return fallbackPlans;

  const supabase = createClient<Database>(supabaseUrl, supabasePublishableKey, {
    auth: { persistSession: false },
  });
  const { data, error } = await supabase
    .from("plans")
    .select(
      "code, name, description, price_cents, message_quota, features, highlight",
    )
    .eq("active", true)
    .order("sort_order");

  if (error || !data?.length) {
    if (error)
      console.error("[planos] falha ao ler do Supabase:", error.message);
    return fallbackPlans;
  }

  return data.map((p) =>
    withQuota({
      code: p.code,
      name: p.name,
      description: p.description,
      priceCents: p.price_cents,
      messageQuota: p.message_quota,
      features: Array.isArray(p.features) ? p.features.map(String) : [],
      highlight: p.highlight,
    }),
  );
}

export { formatPrice } from "@/lib/format";
