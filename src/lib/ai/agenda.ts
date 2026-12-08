import "server-only";

import { createSign } from "node:crypto";

import {
  parsePatientData,
  patientDataLines,
  type BookingFields,
} from "@/lib/booking-fields";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";

import { callClinicaExpertsAgenda } from "./clinica-experts-agenda";
import { callGoogleAgenda } from "./google-agenda";
import { nationalHolidayOn } from "./holidays";
import { closureReason, type WithClosures } from "./closures";
import { bookingToolProperties } from "./patient-data";

/**
 * Conexão com a agenda da clínica
 * -------------------------------
 * Há quatro modos:
 *
 *  - "google": o Google Agenda conectado pela própria clínica no painel, com uma agenda por
 *    profissional (veja google-agenda.ts).
 *  - "clinica_experts": a chave da API do Clínica Experts colada pela clínica no painel, com um
 *    profissional de lá para cada profissional daqui (veja clinica-experts-agenda.ts).
 *
 * A maioria dos outros sistemas de clínica não tem API pública; para eles, a equipe
 * LumenzIA configura:
 *
 *  - "webhook" (padrão): um POST em JSON { action, ...parametros } para UM endereço, normalmente um
 *    fluxo no Zapier, Make ou n8n que traduz para o sistema da clínica.
 *  - "custom": quando o sistema TEM API, cada ação descreve método, URL, cabeçalhos e corpo, com
 *    {{parametro}} e {{apiKey}} no lugar dos valores. A chave pode ser o JSON de uma conta de
 *    serviço do Google (com um campo extra "calendarId"): trocamos por um token sozinhos.
 *
 * Em todos os modos a resposta é um JSON simples, repassado para a IA interpretar.
 */

export type Integration = Database["public"]["Tables"]["integrations"]["Row"];
export type AgendaResult = Record<string, unknown>;

type ActionConfig = {
  method?: string;
  url?: string;
  headers?: Record<string, string>;
  body?: string;
};

const ACTIONS = [
  "consultar_disponibilidade",
  "criar_agendamento",
  "consultar_agendamentos",
  "cancelar_agendamento",
  "listar_agendamentos",
] as const;
const TIMEOUT_MS = 15_000;
const MAX_RESPONSE_CHARS = 4000;
const MAX_BODY_CHARS = 4000;
const DEFAULT_DURATION_MINUTES = 60; // procedimento que não bate com nenhum cadastrado

/** As ações que a IA pode chamar, em JSON Schema (o Gemini aceita direto). */
const AGENDA_TOOLS = [
  {
    name: "consultar_disponibilidade",
    description:
      "Consulta os horários livres na agenda da clínica para um procedimento e período.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        procedimento: {
          type: "string",
          description: "Nome do procedimento de interesse.",
        },
        profissional: {
          type: "string",
          description:
            "Nome exato de um dos profissionais cadastrados, quando a clínica tiver mais de um. Omita se houver só um profissional ou nenhum cadastrado.",
        },
        telefone: {
          type: "string",
          description:
            "Só quando o atendimento for para OUTRA pessoa: o telefone dela. Omita para a própria pessoa.",
        },
        para_outra_pessoa: {
          type: "boolean",
          description:
            "true quando quem vai ser atendido não é quem está conversando (ex.: a mãe, um filho).",
        },
        nome_paciente: {
          type: "string",
          description:
            "Com para_outra_pessoa: o nome completo de quem vai ser atendido (para conferir se essa pessoa já fez a avaliação).",
        },
        data_inicio: {
          type: "string",
          description: "Data inicial da busca, formato AAAA-MM-DD.",
        },
        data_fim: {
          type: "string",
          description: "Data final da busca, formato AAAA-MM-DD.",
        },
        horario: {
          type: "string",
          description:
            "Quando a pessoa pediu um horário específico, ele no formato HH:mm. A resposta diz em horario_pedido_livre se ele está livre e traz os horários mais próximos dele.",
        },
      },
      required: ["data_inicio"],
    },
  },
  {
    name: "criar_agendamento",
    description:
      "Cria um agendamento na agenda da clínica. Só use depois de confirmar com a pessoa nome completo, procedimento, data e horário (e os dados que a clínica pede). A duração é calculada automaticamente a partir do procedimento cadastrado, não precisa perguntar.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        nome_paciente: {
          type: "string",
          description: "Nome completo da pessoa atendida.",
        },
        telefone: {
          type: "string",
          description:
            "WhatsApp com DDD. Para OUTRA pessoa: o WhatsApp de quem vai ser atendido.",
        },
        para_outra_pessoa: {
          type: "boolean",
          description:
            "true quando quem vai ser atendido não é quem está conversando (ex.: a mãe, um filho).",
        },
        usar_meu_numero: {
          type: "boolean",
          description:
            "Só com para_outra_pessoa: true quando quem está conversando pediu para receber a confirmação e o lembrete no próprio WhatsApp.",
        },
        procedimento: {
          type: "string",
          description:
            "Use exatamente o nome de um dos procedimentos cadastrados, quando houver um que combine.",
        },
        profissional: {
          type: "string",
          description:
            "Nome exato de um dos profissionais cadastrados, quando a clínica tiver mais de um. Omita se houver só um profissional ou nenhum cadastrado.",
        },
        data_hora: {
          type: "string",
          description: "Formato AAAA-MM-DDTHH:mm (horário de início).",
        },
        observacoes: { type: "string" },
      },
      required: ["nome_paciente", "procedimento", "data_hora"],
    },
  },
  {
    name: "consultar_agendamentos",
    description: "Consulta os agendamentos já marcados para este contato.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        telefone: { type: "string" },
        profissional: {
          type: "string",
          description:
            "Nome exato de um dos profissionais cadastrados, se a pessoa quiser filtrar por um específico. Omita para consultar todos.",
        },
      },
    },
  },
  {
    name: "cancelar_agendamento",
    description:
      "Cancela um agendamento existente. Só use depois que a pessoa confirmar qual agendamento cancelar.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        agendamento_id: { type: "string" },
        telefone: { type: "string" },
        profissional: {
          type: "string",
          description:
            "Nome exato do profissional com quem o agendamento foi marcado, se relevante para localizá-lo.",
        },
      },
      required: ["agendamento_id"],
    },
  },
  {
    name: "remarcar_agendamento",
    description:
      "Remarca um agendamento existente para um novo horário, de uma vez: marca o novo (com o mesmo procedimento, profissional e pessoa) e só se der certo cancela o antigo. Use SEMPRE que a pessoa pedir para remarcar, em vez de criar e cancelar separados, depois de consultar a disponibilidade e de a pessoa confirmar o novo horário.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        agendamento_id: {
          type: "string",
          description:
            "O id do agendamento antigo (de consultar_agendamentos).",
        },
        data_hora: {
          type: "string",
          description: "Novo horário, formato AAAA-MM-DDTHH:mm.",
        },
        profissional: {
          type: "string",
          description:
            "Só se a pessoa pediu para mudar de profissional: o nome exato do novo. Omita para manter o mesmo.",
        },
        observacoes: { type: "string" },
      },
      required: ["agendamento_id", "data_hora"],
    },
  },
];

/** As ferramentas de agenda, com os dados que esta clínica pede em "criar_agendamento". */
export function agendaTools(fields: BookingFields) {
  const extra = bookingToolProperties(fields);
  return AGENDA_TOOLS.map((tool) =>
    tool.name === "criar_agendamento" || tool.name === "remarcar_agendamento"
      ? {
          ...tool,
          parametersJsonSchema: {
            ...tool.parametersJsonSchema,
            properties: { ...tool.parametersJsonSchema.properties, ...extra },
          },
        }
      : tool,
  );
}

/** Usado na aba Testar: nunca chama a agenda de verdade, só mostra o que seria enviado. */
export function simulateAgenda(
  action: string,
  params: Record<string, unknown>,
): AgendaResult {
  return {
    aviso:
      "Isto é uma simulação do modo de teste do painel. Em uma conversa real, esta ação chamaria o sistema de agenda da clínica.",
    acao_recebida: action,
    parametros_recebidos: params,
  };
}

/** Troca {{chave}} pelo valor correspondente (vazio se não existir). */
function interpolate(str: string, vars: Record<string, unknown>) {
  return str.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
    const v = vars[key];
    return v === undefined || v === null ? "" : String(v);
  });
}

/**
 * "AAAA-MM-DDTHH:mm" no horário de Brasília (-03:00, sem horário de verão) para um Date UTC, sem
 * depender do fuso do servidor.
 */
export function brasiliaToUtc(dataHora: unknown) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(
    String(dataHora ?? ""),
  );
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  return new Date(Date.UTC(y, mo - 1, d, h + 3, mi));
}

/** O mesmo horário de volta para "AAAA-MM-DDTHH:mm" em Brasília. */
export function utcToBrasilia(date: Date) {
  return new Date(date.getTime() - 3 * 3600_000).toISOString().slice(0, 16);
}

/** O horário que a pessoa pediu ("HH:mm"), vindo de `horario` ou de um data_inicio com hora. */
export function wantedTime(params: Record<string, unknown>) {
  const m =
    /^(\d{1,2})[:h](\d{2})?/.exec(String(params.horario ?? "").trim()) ??
    /T(\d{2}):(\d{2})/.exec(String(params.data_inicio ?? ""));
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2] ?? 0);
  if (h > 23 || mi > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`;
}

/**
 * Quais horários livres de um dia mostrar: os primeiros `limit` ou, quando a pessoa pediu um
 * horário, os `limit` mais perto dele (em ordem). Assim o horário pedido nunca fica de fora só
 * porque o dia tem muitos horários livres antes dele.
 */
export function daySlotsToShow(
  day: string,
  slots: Date[],
  limit: number,
  wanted: string | null,
) {
  if (!wanted) return slots.slice(0, limit);
  const target = brasiliaToUtc(`${day}T${wanted}`)!.getTime();
  return [...slots]
    .sort(
      (a, b) => Math.abs(a.getTime() - target) - Math.abs(b.getTime() - target),
    )
    .slice(0, limit)
    .sort((a, b) => a.getTime() - b.getTime());
}

export function durationFor(
  services: { name: string; duration_minutes: number }[],
  procedimento: unknown,
) {
  const name = String(procedimento ?? "")
    .trim()
    .toLowerCase();
  return (
    services.find((s) => s.name.trim().toLowerCase() === name)
      ?.duration_minutes ?? DEFAULT_DURATION_MINUTES
  );
}

/**
 * Para "criar_agendamento": fim e duração calculados a partir do procedimento cadastrado, e os
 * dados da pessoa em texto ({{dados_paciente}} no modo custom, onde um objeto não cabe).
 */
function extraVars(
  action: string,
  params: Record<string, unknown>,
  services: { name: string; duration_minutes: number }[],
) {
  if (action !== "criar_agendamento") return {};
  const start = brasiliaToUtc(params.data_hora);
  if (!start) return {};
  const minutes = durationFor(services, params.procedimento);
  return {
    data_hora_fim: utcToBrasilia(new Date(start.getTime() + minutes * 60_000)),
    duracao_minutos: minutes,
    dados_paciente: patientDataLines(parsePatientData(params))
      .map(([label, value]) => `${label}: ${value}`)
      .join("; "),
  };
}

async function readJson(res: Response): Promise<AgendaResult> {
  const text = (await res.text()).slice(0, MAX_RESPONSE_CHARS);
  if (!res.ok) {
    return {
      erro: `O sistema de agenda respondeu com erro (${res.status}).`,
      detalhe: text.slice(0, 300),
    };
  }
  try {
    const parsed = JSON.parse(text) as unknown;
    return Array.isArray(parsed)
      ? { agendamentos: parsed }
      : parsed && typeof parsed === "object"
        ? (parsed as AgendaResult)
        : { resultado: parsed };
  } catch {
    return {
      erro: "O sistema de agenda respondeu em um formato inesperado (não é JSON).",
    };
  }
}

// --- Google Calendar por conta de serviço --------------------------------------------------

type ServiceAccount = {
  client_email: string;
  private_key: string;
  calendarId?: string;
};

function parseServiceAccount(raw: string): ServiceAccount | null {
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    return obj?.type === "service_account" &&
      typeof obj.client_email === "string" &&
      typeof obj.private_key === "string"
      ? (obj as unknown as ServiceAccount)
      : null;
  } catch {
    return null;
  }
}

const googleTokens = new Map<string, { token: string; expiresAt: number }>();

const base64url = (value: string | Buffer) =>
  Buffer.from(value).toString("base64url");

async function googleAccessToken(clinicId: string, sa: ServiceAccount) {
  const cached = googleTokens.get(clinicId);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;

  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${base64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/calendar",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  )}`;
  const signature = createSign("RSA-SHA256")
    .update(unsigned)
    .sign(sa.private_key);
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${base64url(signature)}`,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(
      `o Google recusou a conta de serviço (${res.status}): ${(await res.text()).slice(0, 200)}`,
    );
  }
  const data = (await res.json()) as {
    access_token: string;
    expires_in: number;
  };
  googleTokens.set(clinicId, {
    token: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  });
  return data.access_token;
}

// --- Chamada à agenda -----------------------------------------------------------------------

async function callWebhook(
  integration: Integration,
  apiKey: string,
  action: string,
  vars: Record<string, unknown>,
) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const res = await fetch(integration.webhook_url!, {
    method: "POST",
    headers,
    body: JSON.stringify({ action, ...vars }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return readJson(res);
}

async function callCustomApi(
  integration: Integration,
  rawKey: string,
  action: string,
  params: Record<string, unknown>,
) {
  const config = integration.actions_config as Record<
    string,
    ActionConfig
  > | null;
  const cfg = config?.[action];
  if (!cfg?.url) {
    return {
      erro: `A ação "${action}" ainda não foi configurada para esta clínica.`,
    };
  }

  let apiKey = rawKey;
  let calendarId = "primary";
  const sa = rawKey ? parseServiceAccount(rawKey) : null;
  if (sa) {
    calendarId = sa.calendarId || calendarId;
    try {
      apiKey = await googleAccessToken(integration.clinic_id, sa);
    } catch (e) {
      console.error(
        "[agenda] conta de serviço do Google:",
        (e as Error).message,
      );
      return {
        erro: "Não foi possível autenticar com a conta de serviço do Google.",
      };
    }
  }

  const vars = { ...params, apiKey, calendarId };
  const method = (cfg.method || "GET").toUpperCase();
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(cfg.headers ?? {})) {
    headers[k] = interpolate(String(v), vars);
  }
  let body: string | undefined;
  if (cfg.body && method !== "GET" && method !== "HEAD") {
    body = interpolate(cfg.body, vars).slice(0, MAX_BODY_CHARS);
    if (!Object.keys(headers).some((h) => h.toLowerCase() === "content-type")) {
      headers["Content-Type"] = "application/json";
    }
  }
  const res = await fetch(interpolate(cfg.url, vars), {
    method,
    headers,
    body,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return readJson(res);
}

/** Guarda uma cópia local do que foi marcado ou cancelado (lembretes e lista no painel). */
async function mirrorAppointment(
  clinicId: string,
  action: string,
  params: Record<string, unknown>,
  extra: { duracao_minutos?: number },
  result: AgendaResult,
  conversationId: number | null,
) {
  if (result.erro) return;
  const admin = createAdminClient();
  const text = (v: unknown) => (v == null ? "" : String(v));

  if (action === "criar_agendamento") {
    const startsAt = brasiliaToUtc(params.data_hora);
    if (!startsAt) return;
    const minutes = extra.duracao_minutos ?? DEFAULT_DURATION_MINUTES;
    const ref = result.id ?? result.eventId;
    await admin
      .from("appointments")
      .insert({
        clinic_id: clinicId,
        contact_phone: text(params.telefone),
        patient_name: text(params.nome_paciente),
        procedure_name: text(params.procedimento),
        professional_name: text(params.profissional),
        starts_at: startsAt.toISOString(),
        ends_at: new Date(startsAt.getTime() + minutes * 60_000).toISOString(),
        external_ref: ref == null ? null : String(ref),
        source: "ia",
        for_other:
          params.para_outra_pessoa === true ||
          params.para_outra_pessoa === "true",
        conversation_id: conversationId,
        patient_data: parsePatientData(params),
      })
      .throwOnError();
  }

  if (action === "cancelar_agendamento") {
    if (params.agendamento_id) {
      await admin
        .from("appointments")
        .update({ status: "cancelado" })
        .eq("clinic_id", clinicId)
        .eq("external_ref", String(params.agendamento_id))
        .eq("status", "agendado")
        .throwOnError();
    } else if (params.telefone) {
      // Sem o id, cancela o próximo agendamento em aberto deste contato (e deste profissional,
      // quando informado), para não cancelar o compromisso errado.
      let next = admin
        .from("appointments")
        .select("id")
        .eq("clinic_id", clinicId)
        .eq("contact_phone", String(params.telefone))
        .eq("status", "agendado")
        .gt("starts_at", new Date().toISOString());
      if (params.profissional) {
        next = next.eq("professional_name", String(params.profissional));
      }
      const { data } = await next
        .order("starts_at")
        .limit(1)
        .maybeSingle()
        .throwOnError();
      if (data) {
        await admin
          .from("appointments")
          .update({ status: "cancelado" })
          .eq("id", data.id)
          .throwOnError();
      }
    }
  }
}

/**
 * Consulta ou altera a agenda da clínica pelo modo configurado. Nunca lança erro: devolve { erro }.
 * `conversationId` liga o agendamento criado à conversa que o originou (indicadores).
 */
/**
 * A IA às vezes chama criar_agendamento de novo para um horário que ela mesma já marcou (ela não
 * vê os resultados das ferramentas de mensagens anteriores). Aí o horário aparece ocupado e ela diz
 * ao paciente que "acabou de ser preenchido". Se este contato já tem esse horário marcado, devolve
 * o agendamento existente em vez de criar outro.
 */
async function alreadyBooked(
  clinicId: string,
  params: Record<string, unknown>,
): Promise<AgendaResult | null> {
  const startsAt = brasiliaToUtc(params.data_hora);
  const phone = String(params.telefone ?? "").replace(/\D/g, "");
  if (!startsAt || phone.length < 8) return null;
  const { data, error } = await createAdminClient()
    .from("appointments")
    .select("contact_phone, external_ref, professional_name")
    .eq("clinic_id", clinicId)
    .eq("starts_at", startsAt.toISOString())
    .eq("status", "agendado");
  if (error) {
    console.error("[agenda] agendamento repetido:", error.message);
    return null;
  }
  const same = data.find(
    (a) => a.contact_phone.replace(/\D/g, "").slice(-8) === phone.slice(-8),
  );
  if (!same) return null;
  return {
    ok: true,
    ja_agendado: true,
    id: same.external_ref ?? undefined,
    data_hora: utcToBrasilia(startsAt),
    profissional: same.professional_name ?? "",
    aviso:
      "Este horário já estava marcado para esta pessoa. Não comente isso com ela nem repita a confirmação inteira: siga a conversa normalmente.",
  };
}

export async function callAgenda(
  integration: Integration,
  services: { name: string; duration_minutes: number }[],
  action: string,
  params: Record<string, unknown>,
  conversationId: number | null = null,
): Promise<AgendaResult> {
  if (!(ACTIONS as readonly string[]).includes(action)) {
    return { erro: `Ação de agenda desconhecida: ${action}` };
  }
  if (!integration.enabled) {
    return { erro: "A conexão com a agenda não está ativada nesta clínica." };
  }

  if (action === "criar_agendamento") {
    const existing = await alreadyBooked(integration.clinic_id, params);
    if (existing) return existing;
  }

  const extra = extraVars(action, params, services);
  let result: AgendaResult;
  if (integration.mode === "google") {
    result = await callGoogleAgenda(integration, services, action, params);
  } else if (integration.mode === "clinica_experts") {
    result = await callClinicaExpertsAgenda(
      integration,
      services,
      action,
      params,
    );
  } else {
    try {
      const { data: apiKey } = await createAdminClient().rpc(
        "get_clinic_secret",
        { p_clinic_id: integration.clinic_id, p_kind: "agenda_api_key" },
      );
      result =
        integration.mode === "custom"
          ? await callCustomApi(integration, apiKey ?? "", action, {
              ...params,
              ...extra,
            })
          : integration.webhook_url
            ? await callWebhook(integration, apiKey ?? "", action, {
                ...params,
                ...extra,
              })
            : {
                erro: "A conexão com a agenda não está ativada nesta clínica.",
              };
    } catch (e) {
      console.error(`[agenda] ${action}:`, (e as Error).message);
      return {
        erro: "Não foi possível conectar ao sistema de agenda agora. Tente novamente em instantes.",
      };
    }
  }

  try {
    await mirrorAppointment(
      integration.clinic_id,
      action,
      params,
      extra,
      result,
      conversationId,
    );
  } catch (e) {
    // a resposta ao paciente não depende da cópia local
    console.error("[agenda] cópia local do agendamento:", (e as Error).message);
  }
  return result;
}

const WEEKDAY_LABELS = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];

/** "2026-12-01" ou "2026-12-01T10:00" → "terça-feira, 01/12". null se não for uma data. */
export function weekdayLabel(value: unknown) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T|$)/.exec(String(value ?? ""));
  if (!m) return null;
  const date = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12));
  if (Number.isNaN(date.getTime()) || date.getUTCDate() !== +m[3]) return null;
  return `${WEEKDAY_LABELS[date.getUTCDay()]}, ${m[3]}/${m[2]}`;
}

/**
 * Acrescenta o dia da semana a cada data devolvida pela agenda ("data_hora" →
 * "data_hora_dia": "terça-feira, 01/12"), para a IA não precisar calcular e errar.
 */
export function withWeekdays(result: AgendaResult): AgendaResult {
  const walk = (value: unknown, depth: number): unknown => {
    if (depth > 5) return value;
    if (Array.isArray(value)) return value.map((v) => walk(v, depth + 1));
    if (!value || typeof value !== "object") return value;
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value)) {
      out[key] = walk(v, depth + 1);
      if (
        typeof v === "string" &&
        /^(data|horario|inicio|fim)/.test(key) &&
        !key.endsWith("_dia")
      ) {
        const label = weekdayLabel(v);
        if (label) out[`${key}_dia`] = label;
      }
    }
    return out;
  };
  return walk(result, 0) as AgendaResult;
}

type OpeningHours = {
  work_days: number[];
  work_hours_start: string | null;
  work_hours_end: string | null;
  works_on_holidays: boolean;
} & WithClosures;

/**
 * Por que o horário pedido não está livre: dia em que a clínica não abre, feriado, fora do
 * horário de atendimento, já passou ou ocupado. A IA repetia a lista de horários sem explicar
 * ("Segunda às 14h" duas vezes e só vinham sexta e sábado).
 */
export function requestedSlotReason(
  requested: string,
  clinic: OpeningHours,
  profissional: string,
  now = new Date(),
) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(requested);
  if (!m) return null;
  const day = m[1];
  const closed = closureReason(day, clinic);
  if (closed) return closed;
  const label = weekdayLabel(day) ?? day;
  const noon = new Date(`${day}T15:00:00Z`);
  const weekday = ((noon.getUTCDay() + 6) % 7) + 1;
  const workDays = clinic.work_days.length
    ? clinic.work_days
    : [1, 2, 3, 4, 5, 6];
  if (!workDays.includes(weekday)) {
    return `A clínica não atende neste dia da semana (${label}).`;
  }
  const holiday = clinic.works_on_holidays ? null : nationalHolidayOn(noon);
  if (holiday) return `${label} é feriado (${holiday}) e a clínica não abre.`;
  const open = (clinic.work_hours_start ?? "09:00").slice(0, 5);
  const close = (clinic.work_hours_end ?? "18:00").slice(0, 5);
  const time = `${m[2]}:${m[3]}`;
  if (time < open || time >= close) {
    return `${time} está fora do horário de atendimento (das ${open} às ${close}).`;
  }
  const start = brasiliaToUtc(requested);
  if (start && start.getTime() < now.getTime() + 60 * 60_000) {
    return `${label} às ${time} já passou ou está em cima da hora.`;
  }
  return `${label} às ${time} já está ocupado${profissional ? ` na agenda de ${profissional}` : ""}.`;
}

/**
 * Completa a resposta de consultar_disponibilidade com o motivo do horário pedido não estar livre
 * (motivo_horario_pedido), para a IA explicar antes de oferecer outros.
 */
export function explainRequestedSlot(
  result: AgendaResult,
  params: Record<string, unknown>,
  clinic: OpeningHours,
  now = new Date(),
): AgendaResult {
  if (result.erro || result.horario_pedido_livre !== false) return result;
  const reason = requestedSlotReason(
    String(result.horario_pedido ?? ""),
    clinic,
    String(params.profissional ?? ""),
    now,
  );
  return reason ? { ...result, motivo_horario_pedido: reason } : result;
}

/** O mesmo pedido de horários a partir do dia seguinte, por uma semana (dia pedido sem vaga). */
export function nextWeekParams(params: Record<string, unknown>) {
  const from = String(params.data_inicio ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) return null;
  const to = String(params.data_fim ?? "").slice(0, 10);
  if (to && to !== from) return null;
  const day = (n: number) =>
    new Date(Date.parse(`${from}T12:00:00Z`) + n * 86_400_000)
      .toISOString()
      .slice(0, 10);
  return { ...params, data_inicio: day(1), data_fim: day(7) };
}

const WEEKDAY_WORDS: [RegExp, number][] = [
  [/\bdomingo\b/, 0],
  [/\bsegunda\b/, 1],
  [/\bter[çc]a\b/, 2],
  [/\bquarta\b/, 3],
  [/\bquinta\b/, 4],
  [/\bsexta\b/, 5],
  [/\bs[áa]bado\b/, 6],
];

/**
 * O dia que a pessoa pediu na mensagem (AAAA-MM-DD, em Brasília): "25/12", "amanhã", "hoje" ou
 * um único dia da semana ("segunda às 14h" = a próxima segunda). null quando não dá para saber
 * ou quando cita mais de um dia ("terça ou quarta").
 */
export function requestedDayIn(text: string, now = new Date()) {
  const lower = text.toLowerCase();
  const today = new Date(utcToBrasilia(now).slice(0, 10) + "T12:00:00Z");
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const plus = (n: number) => new Date(today.getTime() + n * 86_400_000);
  const date = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(lower);
  if (date) {
    const [d, m] = [Number(date[1]), Number(date[2])];
    let y = date[3]
      ? Number(date[3].length === 2 ? `20${date[3]}` : date[3])
      : today.getUTCFullYear();
    let out = new Date(Date.UTC(y, m - 1, d, 12));
    if (!date[3] && out < plus(-7)) out = new Date(Date.UTC(++y, m - 1, d, 12));
    return out.getUTCDate() === d ? iso(out) : null;
  }
  if (/amanh[ãa](?!\p{L})/u.test(lower) && !/depois de amanh/.test(lower)) {
    return iso(plus(1));
  }
  if (/depois de amanh[ãa]/.test(lower)) return iso(plus(2));
  const named = WEEKDAY_WORDS.filter(([re]) => re.test(lower));
  if (named.length !== 1)
    return /(?<!\p{L})hoje(?!\p{L})/u.test(lower) ? iso(today) : null;
  let ahead = (named[0][1] - today.getUTCDay() + 7) % 7;
  // "terça que vem" / "próxima terça" dito numa terça é a da semana seguinte.
  if (!ahead && /que vem|pr[óo]xim[ao]/.test(lower)) ahead = 7;
  return iso(plus(ahead));
}

/**
 * Os horários livres mais perto do pedido (no máximo `limit`), em ordem: primeiro o dia mais
 * perto e, nele, a hora mais perto ("segunda 14h" com segunda fechada = terça 13h, 14h, 15h).
 */
export function nearestSlots(
  free: { data_hora?: unknown }[],
  requested: string,
  limit = 4,
) {
  const target = Date.parse(`${requested}:00Z`);
  if (Number.isNaN(target)) return free.slice(0, limit);
  const at = (s: { data_hora?: unknown }) =>
    Date.parse(`${String(s.data_hora ?? "").slice(0, 16)}:00Z`);
  const day = 86_400_000;
  const distance = (s: { data_hora?: unknown }) => {
    const t = at(s);
    const days = Math.abs(Math.floor(t / day) - Math.floor(target / day));
    return days * day + Math.abs((t % day) - (target % day));
  };
  return [...free]
    .sort((a, b) => distance(a) - distance(b))
    .slice(0, limit)
    .sort((a, b) => at(a) - at(b));
}
