/**
 * Aba Vendas do /admin: em que situação comercial cada clínica está e o que o vendedor faz com
 * ela. Funções puras (testadas em tests/unit/vendas.test.ts), sem consulta ao banco.
 */

/** Plano do acesso da clínica interna da LumenzIA (migração 0048). Nunca é vendido. */
export const INTERNAL_PLAN_CODE = "interno";

export type SalesStage =
  "nao_assinou" | "cortesia" | "pagante" | "cancelou" | "recusado" | "vencida";

export const SALES_STAGES: {
  id: SalesStage;
  label: string;
  /** O que o vendedor costuma fazer nessa situação. */
  hint: string;
}[] = [
  {
    id: "nao_assinou",
    label: "Cadastrou e não assinou",
    hint: "Ligar, entender o que faltou e oferecer uma cortesia.",
  },
  {
    id: "cortesia",
    label: "Em cortesia",
    hint: "Ajudar a conectar o WhatsApp e convidar para assinar antes de acabar.",
  },
  {
    id: "recusado",
    label: "Pagamento recusado",
    hint: "Avisar para trocar o cartão antes de perder o acesso.",
  },
  {
    id: "cancelou",
    label: "Cancelou a renovação",
    hint: "Ainda tem acesso: perguntar o motivo e tentar reverter.",
  },
  {
    id: "vencida",
    label: "Assinatura vencida",
    hint: "Já saiu: oferecer a volta.",
  },
  {
    id: "pagante",
    label: "Pagante",
    hint: "Cliente em dia: acompanhar o uso e pedir indicações.",
  },
];

export function stageLabel(stage: SalesStage) {
  return SALES_STAGES.find((s) => s.id === stage)!.label;
}

type StageInput = {
  plan_name: string | null;
  is_grant: boolean | null;
  subscription_status: string | null;
  current_period_end: string | null;
  grace_until: string | null;
};

/** Mesma regra de acesso do painel: vale o período e, depois dele, a tolerância. */
export function salesStage(row: StageInput, now = Date.now()): SalesStage {
  if (!row.plan_name) return "nao_assinou";
  const end = row.current_period_end ? Date.parse(row.current_period_end) : 0;
  const grace = row.grace_until ? Date.parse(row.grace_until) : 0;
  if (end > now) {
    if (row.is_grant) return "cortesia";
    return row.subscription_status === "cancelled" ? "cancelou" : "pagante";
  }
  if (grace > now) return "recusado";
  // Cortesia que acabou sem assinatura: para o vendedor, é alguém que ainda não assinou.
  return row.is_grant ? "nao_assinou" : "vencida";
}

/** Dias inteiros até a data (negativo = já passou). */
export function daysUntil(iso: string, now = Date.now()) {
  return Math.ceil((Date.parse(iso) - now) / 86_400_000);
}

/** "2026-11-30" no horário de Brasília. */
export function todayInBrazil(now = Date.now()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date(now));
}

/** Próximo contato marcado para hoje ou que já passou. */
export function isContactDue(nextContactOn: string | null, now = Date.now()) {
  return Boolean(nextContactOn && nextContactOn <= todayInBrazil(now));
}

/** Link para chamar o dono da clínica no WhatsApp, com uma primeira frase pronta. */
export function ownerWhatsappLink(
  phone: string | null,
  ownerName: string | null,
  stage: SalesStage,
) {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  const first = (ownerName ?? "").trim().split(/\s+/)[0];
  const hello = first ? `Olá, ${first}! ` : "Olá! ";
  const body: Record<SalesStage, string> = {
    nao_assinou:
      "Aqui é da LumenzIA. Vi que você criou sua conta e queria saber se posso te ajudar a colocar a recepção inteligente para funcionar na sua clínica.",
    cortesia:
      "Aqui é da LumenzIA. Como está sendo o teste? Posso te ajudar a conectar o WhatsApp ou tirar alguma dúvida?",
    recusado:
      "Aqui é da LumenzIA. O banco recusou a última cobrança da sua assinatura. Quer ajuda para trocar o cartão e não perder o acesso?",
    cancelou:
      "Aqui é da LumenzIA. Vi que você cancelou a renovação. Posso saber o que faltou? Quero entender como podemos melhorar.",
    vencida:
      "Aqui é da LumenzIA. Sentimos sua falta! Posso te mostrar o que há de novo na recepção inteligente?",
    pagante:
      "Aqui é da LumenzIA. Passando para saber como está a recepção inteligente na sua clínica. Posso ajudar em algo?",
  };
  return `https://wa.me/${digits}?text=${encodeURIComponent(hello + body[stage])}`;
}

const DAY = 86_400_000;

/** A partir de quantos dias sem abrir o painel ou sem conversa a clínica entra em "Pouco uso". */
export const IDLE_DAYS = { panel: 14, messages: 7 } as const;

type UsageInput = {
  stage: SalesStage;
  createdAt: string;
  whatsapp: boolean;
  instagram: boolean;
  assistantOn: boolean;
  agendaConnected: boolean;
  agendaInUse: boolean;
  messagesUsed: number | null;
  messageQuota: number | null;
  lastMessageAt: string | null;
  lastPanelAccess: string | null;
};

/**
 * O que a clínica ainda não aproveita do sistema, do mais importante para o menos. Só para quem
 * tem acesso (cortesia ou assinatura): é o assunto do vendedor para ajudar e não perder a cliente.
 */
export function usageGaps(r: UsageInput, now = Date.now()): string[] {
  if (r.stage !== "cortesia" && r.stage !== "pagante" && r.stage !== "cancelou")
    return [];
  const gaps: string[] = [];
  const days = (iso: string) => Math.floor((now - Date.parse(iso)) / DAY);
  if (!r.whatsapp) gaps.push("WhatsApp não conectado");
  else if (!r.assistantOn) gaps.push("Assistente desligada");
  else if (!r.lastMessageAt) gaps.push("Nenhuma conversa ainda");
  else if (days(r.lastMessageAt) >= IDLE_DAYS.messages)
    gaps.push(`Sem conversas há ${days(r.lastMessageAt)} dias`);
  if (!r.lastPanelAccess) {
    if (days(r.createdAt) >= 3)
      gaps.push("Ninguém da clínica entrou no painel");
  } else if (days(r.lastPanelAccess) >= IDLE_DAYS.panel)
    gaps.push(`Ninguém entra no painel há ${days(r.lastPanelAccess)} dias`);
  if (!r.agendaConnected) gaps.push("Agenda não conectada");
  else if (!r.agendaInUse)
    gaps.push("Agenda conectada, mas a assistente não usa");
  if (!r.instagram) gaps.push("Instagram não conectado");
  if (r.messageQuota && (r.messagesUsed ?? 0) >= r.messageQuota * 0.8)
    gaps.push(
      `${Math.round(((r.messagesUsed ?? 0) / r.messageQuota) * 100)}% do plano usado: hora de oferecer um plano maior`,
    );
  return gaps;
}
