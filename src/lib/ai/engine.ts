import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  parseBookingFields,
  parsePatientData,
  type BookingFields,
  type PatientData,
} from "@/lib/booking-fields";
import { normalizePhone } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";

import {
  agendaTools,
  callAgenda,
  explainRequestedSlot,
  nearestSlots,
  nextWeekParams,
  requestedDayIn,
  simulateAgenda,
  withWeekdays,
  utcToBrasilia,
  weekdayLabel,
  type AgendaResult,
  type Integration,
} from "./agenda";
import {
  callFollowUpTool,
  FOLLOW_UP_TOOL,
  type FollowUpMode,
} from "./follow-up";
import { afterClosureParams, closureReason, withoutClosures } from "./closures";
import { callGoogleAgenda } from "./google-agenda";
import { callCloseTool, type ClosingMode } from "./closing";
import { checkEvaluation } from "./evaluation";
import { knownFieldNames, preparePatientData } from "./patient-data";
import {
  allowedUrls,
  buildSystemPrompt,
  CLOSE_MARKER,
  looksBroken,
  looksCut,
  parseReply,
  lastProfessionalNamed,
  professionalAlreadyAsked,
  unverifiedTimes,
  wantsReschedule,
  type AssistantContext,
} from "./prompt";
import { fixWeekdays } from "./weekday-guard";
import {
  AiError,
  chat,
  generateJson,
  type LlmMessage,
  type ToolDeclaration,
} from "./provider";

export { AiError };

const MAX_TOOL_ROUNDS = 5;

/** Vai para a IA (a pessoa não vê) quando ela cita um horário sem ter consultado a agenda. */
const CHECK_AGENDA_NOTE =
  "(Aviso automático do sistema, a pessoa NÃO vê esta mensagem e não a escreveu.) A sua resposta citou horário sem consultar a agenda. Chame consultar_disponibilidade agora para o dia em questão e escreva de novo a resposta para a última mensagem da pessoa, citando só horários que a ferramenta devolver (ou o horário de funcionamento da clínica).";
/**
 * Tempo total para uma resposta (todas as rodadas e novas tentativas). Os webhooks rodam no
 * máximo 60 segundos: o que sobra garante que, se a IA travar, o paciente recebe o aviso de que a
 * equipe vai retornar e a conversa cai na fila, em vez de a função ser cortada no meio.
 */
const REPLY_BUDGET_MS = 40_000;

export type ChatTurn = { role: "user" | "model"; text: string };

export type ToolCall = {
  name: string;
  args: Record<string, unknown>;
  result: AgendaResult;
};

export type { FollowUpMode };

/** O que a aba Testar faz de verdade no Google Agenda quando a clínica liga a opção. */
const REAL_TEST_ACTIONS = new Set([
  "criar_agendamento",
  "consultar_agendamentos",
  "cancelar_agendamento",
]);

/**
 * Agenda: "live" chama o sistema da clínica, "simulate" só mostra o que seria enviado (aba
 * Testar), null desliga as ferramentas.
 */
export type AgendaMode =
  | {
      kind: "live";
      integration: Integration;
      /** null no Instagram enquanto a pessoa não informou o WhatsApp dela. */
      contactPhone: string | null;
      /** O contato desta conversa, para reaproveitar os dados que a pessoa já informou. */
      contactId: string | null;
      conversationId: number;
    }
  /** Aba Testar: marcar, remarcar e cancelar são simulados; a consulta de horários livres lê a
   *  agenda de verdade quando ela está ligada, para o teste mostrar os horários reais. */
  | {
      kind: "simulate";
      integration?: Integration | null;
      /** Aba Testar com o Google Agenda: marca, busca e cancela de verdade, como evento de teste
       *  (título com [TESTE], sem cópia local e sem lembrete). */
      realGoogle?: boolean;
    }
  | null;

/** Tudo o que a IA precisa saber da clínica, lido pelo cliente informado (RLS ou chave secreta). */
export async function loadAssistantContext(
  supabase: SupabaseClient<Database>,
  clinicId: string,
): Promise<AssistantContext & { integration: Integration | null }> {
  const [
    clinic,
    faqs,
    questions,
    images,
    links,
    services,
    professionals,
    integration,
  ] = await Promise.all([
    supabase
      .from("clinics")
      .select(
        "name, assistant_name, tone, business_info, past_conversations, behavior_rules, work_days, work_hours_start, work_hours_end, works_on_holidays, extra_closed_dates, require_evaluation, evaluation_validity_days, booking_fields, google_review_url, clinic_closures(starts_on, ends_on, note)",
      )
      .eq("id", clinicId)
      .single()
      .throwOnError(),
    supabase
      .from("faqs")
      .select("question, answer")
      .eq("clinic_id", clinicId)
      .order("sort_order")
      .order("id")
      .throwOnError(),
    supabase
      .from("ai_questions")
      .select("question")
      .eq("clinic_id", clinicId)
      .order("sort_order")
      .order("id")
      .throwOnError(),
    supabase
      .from("images")
      .select("id, storage_path, description, album, kind")
      .eq("clinic_id", clinicId)
      .order("created_at")
      .order("id")
      .throwOnError(),
    supabase
      .from("clinic_links")
      .select("name, url, description")
      .eq("clinic_id", clinicId)
      .order("sort_order")
      .order("id")
      .throwOnError(),
    supabase
      .from("services")
      .select("id, name, duration_minutes, kind, required_evaluation_id")
      .eq("clinic_id", clinicId)
      .order("sort_order")
      .order("id")
      .throwOnError(),
    supabase
      .from("professionals")
      .select("name")
      .eq("clinic_id", clinicId)
      .order("sort_order")
      .order("id")
      .throwOnError(),
    supabase
      .from("integrations")
      .select("*")
      .eq("clinic_id", clinicId)
      .maybeSingle()
      .throwOnError(),
  ]);

  const { clinic_closures: closures, ...clinicRow } = clinic.data;
  return {
    clinic: { ...clinicRow, closures },
    faqs: faqs.data,
    questions: questions.data,
    images: images.data,
    links: links.data,
    // Cada procedimento leva o nome da avaliação que vale para ele (null = qualquer avaliação).
    services: services.data.map(({ required_evaluation_id, ...s }) => ({
      ...s,
      required_evaluation:
        services.data.find((e) => e.id === required_evaluation_id)?.name ??
        null,
    })),
    professionals: professionals.data,
    integration: integration.data,
  };
}

/**
 * Com a avaliação obrigatória, barra a consulta de horários e o agendamento de um procedimento
 * para quem ainda não tem avaliação válida, antes de chegar à agenda da clínica.
 */
async function evaluationBlock(
  clinicId: string,
  context: AssistantContext,
  action: string,
  args: Record<string, unknown>,
): Promise<AgendaResult | null> {
  if (action !== "criar_agendamento" && action !== "consultar_disponibilidade")
    return null;
  try {
    return await checkEvaluation(
      createAdminClient(),
      clinicId,
      context.clinic,
      context.services,
      args,
    );
  } catch (e) {
    console.error("[avaliação] conferência:", (e as Error).message);
    return {
      erro: "Não foi possível confirmar a avaliação desta pessoa agora. Peça para aguardar que a equipe confirma.",
    };
  }
}

/** O que a própria pessoa já informou em agendamentos anteriores (vazio se não der para ler). */
async function loadKnownPatientData(contactId: string | null) {
  if (!contactId) return {};
  const { data, error } = await createAdminClient()
    .from("contacts")
    .select("patient_data")
    .eq("id", contactId)
    .maybeSingle();
  if (error) console.error("[agenda] dados do contato:", error.message);
  return parsePatientData(data?.patient_data);
}

/**
 * Os próximos agendamentos desta pessoa marcados pela LumenzIA, para a IA não marcar de novo o que
 * já está na agenda (ela só vê o texto das mensagens anteriores, não o resultado das ferramentas).
 */
async function loadUpcomingAppointments(
  clinicId: string,
  phone: string | null,
): Promise<string[]> {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 8) return [];
  const { data, error } = await createAdminClient()
    .from("appointments")
    .select(
      "contact_phone, starts_at, procedure_name, professional_name, patient_name",
    )
    .eq("clinic_id", clinicId)
    .eq("status", "agendado")
    .gt("starts_at", new Date().toISOString())
    .like("contact_phone", `%${digits.slice(-8)}`)
    .order("starts_at")
    .limit(5);
  if (error) {
    console.error("[agenda] próximos agendamentos:", error.message);
    return [];
  }
  return data.map((a) => {
    const at = utcToBrasilia(new Date(a.starts_at));
    return [
      `${at.slice(8, 10)}/${at.slice(5, 7)}/${at.slice(0, 4)} às ${at.slice(11)}`,
      a.procedure_name,
      a.professional_name && `com ${a.professional_name}`,
      a.patient_name && `(${a.patient_name})`,
    ]
      .filter(Boolean)
      .join(" · ");
  });
}

const samePhone = (a: unknown, b: string) =>
  normalizePhone(String(a ?? "")) === normalizePhone(b);

type LinkedAppointment = {
  id: string;
  telefone: string;
  data_hora: string;
  procedimento: string;
  profissional: string;
  nome_paciente: string;
};

/**
 * Os próximos agendamentos que a IA marcou nas conversas deste contato (inclusive para outra
 * pessoa, no número dela). Só eles podem ser vistos e cancelados sem conferir o número.
 */
async function linkedAppointments(
  contactId: string | null,
): Promise<LinkedAppointment[]> {
  if (!contactId) return [];
  const admin = createAdminClient();
  const { data: conversations, error } = await admin
    .from("conversations")
    .select("id")
    .eq("contact_id", contactId);
  if (error || !conversations.length) {
    if (error) console.error("[agenda] conversas do contato:", error.message);
    return [];
  }
  const { data, error: apptError } = await admin
    .from("appointments")
    .select(
      "external_ref, contact_phone, starts_at, procedure_name, professional_name, patient_name",
    )
    .in(
      "conversation_id",
      conversations.map((c) => c.id),
    )
    .eq("status", "agendado")
    .gt("starts_at", new Date().toISOString())
    .not("external_ref", "is", null)
    .order("starts_at")
    .limit(10);
  if (apptError) {
    console.error("[agenda] agendamentos do contato:", apptError.message);
    return [];
  }
  return data.map((a) => ({
    id: a.external_ref!,
    telefone: a.contact_phone,
    data_hora: utcToBrasilia(new Date(a.starts_at)),
    procedimento: a.procedure_name,
    profissional: a.professional_name,
    nome_paciente: a.patient_name,
  }));
}

/** O item como a IA vê (sem o número, que pode ser de outra pessoa). */
const publicItem = (a: LinkedAppointment) => ({
  id: a.id,
  data_hora: a.data_hora,
  procedimento: a.procedimento,
  profissional: a.profissional,
  nome_paciente: a.nome_paciente,
});

/** Junta à consulta pelo número os agendamentos marcados nas conversas deste contato. */
function withLinked(
  result: AgendaResult,
  linked: LinkedAppointment[],
): AgendaResult {
  const list = (result as { agendamentos?: unknown }).agendamentos;
  if (!Array.isArray(list) || !linked.length) return result;
  const extra = linked
    .filter(
      (l) =>
        !list.some((a: { id?: unknown }) => sameAppointmentId(a?.id, l.id)),
    )
    .map(publicItem);
  return extra.length
    ? { ...result, agendamentos: [...list, ...extra] }
    : result;
}

/** Instagram sem o número: ver e cancelar só o que este perfil marcou. */
async function byThisProfile(
  agenda: Extract<AgendaMode, { kind: "live" }>,
  context: AssistantContext,
  action: string,
  args: Record<string, unknown>,
): Promise<AgendaResult> {
  const linked = await linkedAppointments(agenda.contactId);
  if (action === "consultar_agendamentos") {
    return linked.length
      ? { agendamentos: linked.map(publicItem) }
      : {
          agendamentos: [],
          aviso:
            "Nenhum agendamento futuro marcado por este perfil do Instagram. Um agendamento feito por outro canal (WhatsApp, telefone) só pode ser visto pelo WhatsApp da clínica.",
        };
  }
  const target = args.agendamento_id
    ? linked.find((a) => sameAppointmentId(a.id, args.agendamento_id))
    : linked.length === 1
      ? linked[0]
      : undefined;
  if (!target) {
    return linked.length
      ? {
          erro: "Confirme com a pessoa qual destes agendamentos cancelar e chame de novo com o agendamento_id dele.",
          agendamentos: linked.map(publicItem),
        }
      : {
          erro: "Este perfil do Instagram não marcou nenhum agendamento futuro. Um agendamento feito por outro canal só pode ser cancelado pelo WhatsApp da clínica.",
        };
  }
  return callAgenda(
    agenda.integration,
    context.services,
    "cancelar_agendamento",
    {
      telefone: target.telefone,
      agendamento_id: target.id,
      profissional: target.profissional || args.profissional,
    },
    agenda.conversationId,
  );
}

/** O id que a IA mandou é deste item? (no Google o id vem como "agenda::evento"). */
export function sameAppointmentId(itemId: unknown, ref: unknown) {
  const id = String(itemId ?? "");
  const r = String(ref ?? "").trim();
  return (
    Boolean(r) && (id === r || id.endsWith(`::${r}`) || r.endsWith(`::${id}`))
  );
}

/** O agendamento é para outra pessoa (a mãe, um filho), não para quem está conversando. */
export const forOther = (args: Record<string, unknown>) =>
  args.para_outra_pessoa === true || args.para_outra_pessoa === "true";
const ownNumber = (args: Record<string, unknown>) =>
  args.usar_meu_numero === true || args.usar_meu_numero === "true";

/**
 * Agendamento para outra pessoa: precisa do WhatsApp de quem vai ser atendido (por onde vão a
 * confirmação e o lembrete), a não ser que quem conversa peça para receber no próprio número.
 * Sem isso, o agendamento ficava no número de quem conversa sem ninguém escolher.
 */
export function otherPersonBlock(
  agenda: Exclude<AgendaMode, null>,
  action: string,
  args: Record<string, unknown>,
): AgendaResult | null {
  if (action !== "criar_agendamento" || !forOther(args)) return null;
  if (ownNumber(args)) {
    if (agenda.kind === "live" && agenda.contactPhone) {
      args.telefone = agenda.contactPhone;
      return null;
    }
    if (agenda.kind !== "live" || normalizePhone(String(args.telefone ?? ""))) {
      return null;
    }
    return {
      erro: "Ainda não sei o WhatsApp de quem está conversando. Peça o número com DDD e chame de novo com ele no campo telefone (mantendo para_outra_pessoa e usar_meu_numero).",
    };
  }
  if (!normalizePhone(String(args.telefone ?? ""))) {
    return {
      motivo: "telefone_de_quem_sera_atendido",
      erro: "O agendamento é para outra pessoa: pergunte se a confirmação e o lembrete devem ir para o WhatsApp de quem vai ser atendido (peça o número com DDD e use no campo telefone) ou para o WhatsApp de quem está conversando (aí chame de novo com usar_meu_numero = true).",
    };
  }
  return null;
}

/**
 * Para "criar_agendamento": confere e completa os dados da pessoa. Os já conhecidos só valem
 * quando o agendamento é para quem está conversando, não para outra pessoa.
 */
function patientDataBlock(
  fields: BookingFields,
  known: PatientData,
  agenda: Exclude<AgendaMode, null>,
  action: string,
  args: Record<string, unknown>,
) {
  if (action !== "criar_agendamento") return null;
  const own =
    !forOther(args) &&
    (agenda.kind !== "live" ||
      agenda.contactPhone === null ||
      samePhone(args.telefone, agenda.contactPhone));
  return preparePatientData(fields, args, own ? known : {});
}

/**
 * A agenda no Instagram, quando ainda não se sabe o WhatsApp da pessoa. Consultar e cancelar
 * valem só para os agendamentos marcados por este mesmo perfil (nas conversas dele): pelo número
 * não dá, qualquer um poderia digitar o de outra pessoa. Agendar pede o número, que passa a ser o
 * do contato.
 */
async function withoutKnownPhone(
  agenda: Extract<AgendaMode, { kind: "live" }>,
  context: AssistantContext,
  fields: BookingFields,
  known: PatientData,
  action: string,
  args: Record<string, unknown>,
): Promise<AgendaResult> {
  if (
    action === "consultar_agendamentos" ||
    action === "cancelar_agendamento"
  ) {
    return byThisProfile(agenda, context, action, args);
  }
  if (
    action === "criar_agendamento" &&
    !normalizePhone(String(args.telefone ?? ""))
  ) {
    return {
      erro: "Falta o WhatsApp da pessoa. Peça o número com DDD (se for de fora do Brasil, com + e o código do país) e chame a ferramenta de novo com ele no campo telefone.",
    };
  }
  const blocked =
    patientDataBlock(fields, known, agenda, action, args) ??
    (await evaluationBlock(
      agenda.integration.clinic_id,
      context,
      action,
      args,
    ));
  if (blocked) return blocked;
  if (
    action === "criar_agendamento" &&
    agenda.contactId &&
    (!forOther(args) || ownNumber(args))
  ) {
    // Antes de agendar: assim o agendamento (e o lembrete) já fica com este contato. O número de
    // outra pessoa (a mãe, um filho) não vira o número de quem conversa.
    const phone = normalizePhone(String(args.telefone));
    const { error } = await createAdminClient().rpc("link_instagram_phone", {
      p_contact_id: agenda.contactId,
      p_phone: phone ?? "",
    });
    if (error) console.error("[instagram] telefone do contato:", error.message);
    // Daqui em diante, nesta conversa, a pessoa é este número (com o 55, como no WhatsApp).
    if (phone) {
      agenda.contactPhone = phone;
      args.telefone = phone;
    }
  }
  const result = await callAgenda(
    agenda.integration,
    context.services,
    action,
    args,
    agenda.conversationId,
  );
  return result;
}

/**
 * Gera a resposta da assistente. `history` termina com a mensagem do paciente. Resolve as
 * chamadas de ferramenta (agenda e retorno combinado, até 5 rodadas) antes do texto final.
 * `previousSummaries` são os resumos das últimas conversas com a mesma pessoa.
 */
export async function generateReply({
  context,
  history,
  agenda,
  followUp = null,
  closing = null,
  sentImageIds = [],
  previousSummaries = [],
  channel = "whatsapp",
}: {
  context: AssistantContext;
  channel?: "whatsapp" | "instagram";
  history: ChatTurn[];
  agenda: AgendaMode;
  followUp?: FollowUpMode;
  closing?: ClosingMode;
  sentImageIds?: string[];
  previousSummaries?: string[];
}) {
  const deadline = Date.now() + REPLY_BUDGET_MS;
  const fields = parseBookingFields(context.clinic.booking_fields);
  const [known, upcomingAppointments] =
    agenda?.kind === "live"
      ? await Promise.all([
          loadKnownPatientData(agenda.contactId),
          loadUpcomingAppointments(
            agenda.integration.clinic_id,
            agenda.contactPhone,
          ),
        ])
      : [{}, []];
  const system = buildSystemPrompt(context, {
    agendaEnabled: agenda !== null,
    knownPatientFields: knownFieldNames(fields, known),
    followUpEnabled: followUp !== null,
    closingEnabled: closing !== null,
    upcomingAppointments,
    sentImageIds,
    previousSummaries,
    channel,
    phoneKnown: !(agenda?.kind === "live" && agenda.contactPhone === null),
    // Ao remarcar vale o profissional do agendamento existente, não a prioridade da clínica.
    professionalAsked:
      !wantsReschedule(history) &&
      professionalAlreadyAsked(
        context.professionals.map((p) => p.name),
        history,
      ),
  });
  const tools: ToolDeclaration[] = [
    ...(agenda ? agendaTools(fields) : []),
    ...(followUp ? [FOLLOW_UP_TOOL] : []),
  ];
  const messages: LlmMessage[] = history
    .filter((m) => m.text.trim())
    .map((m) => ({ role: m.role, text: m.text }));
  if (!messages.some((m) => m.role === "user"))
    throw new AiError("Mensagem vazia.");

  const toolCalls: ToolCall[] = [];
  let raw = "";
  /** Executa uma ferramenta (agenda ou retorno combinado) e guarda a chamada em toolCalls. */
  const lastUserText = history.findLast((m) => m.role === "user")?.text ?? "";
  const runTool = async (
    name: string,
    args: Record<string, unknown>,
    record = true,
  ): Promise<AgendaResult> => {
    let result: AgendaResult;
    if (name === "consultar_disponibilidade" && record && args.horario) {
      // "Segunda às 14h": a IA às vezes consulta a partir de hoje e o horário pedido vira o de
      // hoje. O dia que a pessoa escreveu vale como o dia pedido.
      const day = requestedDayIn(lastUserText);
      if (day && String(args.data_inicio ?? "").slice(0, 10) !== day) {
        args.data_inicio = day;
        if (String(args.data_fim ?? "").slice(0, 10) < day) args.data_fim = day;
      }
    }
    const otherBlock = agenda ? otherPersonBlock(agenda, name, args) : null;
    if (name === FOLLOW_UP_TOOL.name) {
      result = followUp
        ? await callFollowUpTool(followUp, args)
        : { erro: "Ferramenta indisponível." };
    } else if (!agenda) {
      result = { erro: "A agenda não está conectada nesta clínica." };
    } else if (
      name === "criar_agendamento" &&
      closureReason(args.data_hora, context.clinic)
    ) {
      // Fechamento cadastrado em Horários: não marca nada no período, seja qual for a agenda.
      result = {
        erro: `${closureReason(args.data_hora, context.clinic)} Não marque nesse período: ofereça um horário depois dele.`,
      };
    } else if (
      name === "cancelar_agendamento" &&
      wantsReschedule(history) &&
      !toolCalls.some(
        (c) => c.name === "criar_agendamento" && c.result.ok === true,
      )
    ) {
      // Remarcar: o antigo só sai depois que o novo foi marcado, para a pessoa nunca ficar sem
      // horário (a IA às vezes cancelava e depois não conseguia marcar o novo).
      result = {
        erro: "Para remarcar, não cancele: chame remarcar_agendamento com o agendamento_id antigo e o novo data_hora (que a pessoa confirmou). Ele marca o novo e só então cancela o antigo. Se a pessoa ainda não confirmou o novo horário, pergunte antes.",
      };
    } else if (otherBlock) {
      result = otherBlock;
    } else if (agenda.kind === "live" && agenda.contactPhone === null) {
      // Instagram, sem o WhatsApp da pessoa: só dá para ver horários e agendar informando o número.
      result = await withoutKnownPhone(
        agenda,
        context,
        fields,
        known,
        name,
        args,
      );
    } else if (agenda.kind === "live") {
      // Consultar e cancelar valem só para o próprio contato, seja qual for o número pedido.
      if (
        !args.telefone ||
        name === "consultar_agendamentos" ||
        name === "cancelar_agendamento"
      ) {
        args.telefone = agenda.contactPhone;
      }
      // Agendamento marcado nesta conversa (ou numa anterior deste contato) para outro número,
      // como o da mãe: cancelar usa o número dele.
      const linked =
        name === "cancelar_agendamento" || name === "consultar_agendamentos"
          ? await linkedAppointments(agenda.contactId)
          : [];
      const match = linked.find((a) =>
        sameAppointmentId(a.id, args.agendamento_id),
      );
      if (name === "cancelar_agendamento" && match) {
        args.telefone = match.telefone;
      }
      result =
        patientDataBlock(fields, known, agenda, name, args) ??
        (await evaluationBlock(
          agenda.integration.clinic_id,
          context,
          name,
          args,
        )) ??
        (await callAgenda(
          agenda.integration,
          context.services,
          name,
          args,
          agenda.conversationId,
        ));
      if (name === "consultar_agendamentos") {
        result = withLinked(result, linked);
      }
    } else if (
      agenda.realGoogle &&
      agenda.integration?.enabled &&
      agenda.integration.mode === "google" &&
      REAL_TEST_ACTIONS.has(name)
    ) {
      result =
        patientDataBlock(fields, known, agenda, name, args) ??
        (await callGoogleAgenda(
          agenda.integration,
          context.services,
          name,
          args,
          { test: true },
        ));
    } else if (
      name === "consultar_disponibilidade" &&
      agenda.integration?.enabled
    ) {
      result = await callAgenda(
        agenda.integration,
        context.services,
        name,
        args,
      );
    } else {
      result =
        patientDataBlock(fields, known, agenda, name, args) ??
        simulateAgenda(name, args);
    }
    if (name === "consultar_disponibilidade" && agenda && !result.erro) {
      // Nada dos fechamentos entra na lista (o Clínica Experts e outros sistemas não sabem deles).
      result = withoutClosures(result, context.clinic);
      // O horário pedido não está livre: diz o motivo (dia fechado, fechamento, fora do
      // expediente, ocupado).
      result = explainRequestedSlot(result, args, context.clinic);
      // Pedido que não serve: só os 4 horários mais perto dele (a lista inteira confundia).
      if (
        result.motivo_horario_pedido &&
        Array.isArray(result.horarios_livres)
      ) {
        result = {
          ...result,
          horarios_livres: nearestSlots(
            result.horarios_livres as { data_hora?: unknown }[],
            String(result.horario_pedido),
          ),
        };
      }
      // E se o dia pedido não tem vaga nenhuma, já traz a semana seguinte, perto do horário pedido.
      // Se o período pedido começa num fechamento, a semana seguinte é a da volta.
      const free = result.horarios_livres;
      const afterClosure =
        Array.isArray(free) && !free.length && record
          ? afterClosureParams(args, context.clinic)
          : null;
      const next =
        afterClosure?.params ??
        (Array.isArray(free) && !free.length ? nextWeekParams(args) : null);
      if (next) {
        const more = await runTool(name, next, false);
        if (
          Array.isArray(more.horarios_livres) &&
          more.horarios_livres.length
        ) {
          result = {
            ...result,
            horarios_livres: nearestSlots(
              more.horarios_livres as { data_hora?: unknown }[],
              String(result.horario_pedido ?? `${next.data_inicio}T12:00`),
            ),
            aviso: afterClosure
              ? `${afterClosure.reason} Estes são os primeiros horários livres depois dele.`
              : "Não há vaga no dia pedido. Estes são os próximos horários livres, perto do horário pedido.",
          };
        } else if (afterClosure) {
          result = {
            ...result,
            aviso: `${afterClosure.reason} Ofereça uma data depois dele.`,
          };
        }
      }
    }
    result = withWeekdays(result);
    if (record) toolCalls.push({ name, args, result });
    return result;
  };

  /**
   * Remarcar de uma vez: marca o novo horário com os dados do agendamento antigo e só cancela o
   * antigo se o novo der certo. Antes a IA chamava criar e cancelar separados e às vezes esquecia
   * um dos dois (a pessoa ficava sem horário ou com dois).
   */
  const reschedule = async (
    args: Record<string, unknown>,
  ): Promise<AgendaResult> => {
    if (!agenda) return { erro: "A agenda não está conectada nesta clínica." };
    const listed = await runTool("consultar_agendamentos", {});
    const items = Array.isArray(listed.agendamentos)
      ? (listed.agendamentos as Record<string, unknown>[])
      : [];
    const old = items.find((a) => sameAppointmentId(a.id, args.agendamento_id));
    if (!old) {
      return {
        erro: "Agendamento não encontrado. Use o agendamento_id de um destes (confirme com a pessoa qual é).",
        agendamentos: items,
      };
    }
    // A IA às vezes omite o profissional mesmo quando a pessoa pediu para trocar ("passa pro dr
    // Guilherme"): vale o último que a pessoa citou; se não citou nenhum, o do agendamento antigo.
    const named = lastProfessionalNamed(
      context.professionals.map((p) => p.name),
      history,
    );
    if (!args.profissional && named) args.profissional = named;
    const pick = (key: string) => {
      const v = args[key] ?? old[key];
      return v === undefined || v === null || v === "" ? undefined : v;
    };
    const created = await runTool(
      "criar_agendamento",
      Object.fromEntries(
        Object.entries({
          ...args,
          agendamento_id: undefined,
          nome_paciente: pick("nome_paciente"),
          procedimento: pick("procedimento"),
          profissional: pick("profissional"),
          ...(agenda.kind === "live" &&
          old.telefone &&
          agenda.contactPhone &&
          !samePhone(old.telefone, agenda.contactPhone)
            ? { telefone: old.telefone, para_outra_pessoa: true }
            : {}),
        }).filter(([, v]) => v !== undefined),
      ),
    );
    if (created.ok !== true) return created;
    const cancelled = await runTool("cancelar_agendamento", {
      agendamento_id: old.id,
      ...(old.profissional ? { profissional: old.profissional } : {}),
    });
    return cancelled.ok === true
      ? {
          ...created,
          remarcado: true,
          horario_antigo_cancelado: old.data_hora ?? true,
        }
      : {
          ...created,
          aviso:
            "O novo horário foi marcado, mas o antigo não pôde ser cancelado agora. Diga que a equipe vai cancelar o antigo e escreva [[ESCALAR]].",
        };
  };

  let agendaNudged = false;
  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await chat({
      system,
      messages,
      tools,
      temperature: 0.6,
      maxTokens: 1024,
      deadline,
    });
    if (!response.calls.length || !tools.length) {
      raw = response.text;
      // Citou um horário (sugerido, livre ou ocupado) sem olhar a agenda nesta resposta: pede uma
      // vez que consulte e responda de novo. Assim a IA não oferece horário que a agenda recusa.
      const checked = toolCalls.some(
        (c) =>
          c.name === "consultar_disponibilidade" ||
          (c.name === "criar_agendamento" && c.result.ok === true),
      );
      const unverified =
        agenda && !agendaNudged && raw && !checked
          ? unverifiedTimes(raw, history, context.clinic)
          : [];
      if (unverified.length && round < MAX_TOOL_ROUNDS - 1) {
        agendaNudged = true;
        console.warn(
          `[ia] horário sem consultar a agenda: ${unverified.join(", ")}`,
        );
        messages.push(
          { role: "model", text: raw },
          { role: "user", text: CHECK_AGENDA_NOTE },
        );
        raw = "";
        continue;
      }
      break;
    }

    messages.push(response.message);
    const results: { id?: string; name: string; response: AgendaResult }[] = [];
    for (const call of response.calls) {
      const args = { ...call.args };
      const result =
        call.name === "remarcar_agendamento"
          ? withWeekdays(await reschedule(args))
          : await runTool(call.name, args);
      results.push({ id: call.id, name: call.name, response: result });
    }
    messages.push({ role: "tool", results });
  }

  // Às vezes o modelo devolve só o começo de uma frase ("Agendamento ag") ou um monte de
  // reticências e espaços invisíveis: pede de novo uma vez e, se ainda vier ruim depois de
  // marcar, confirma o agendamento com um texto pronto. Resposta quebrada nunca vai ao paciente.
  const bad = (text: string) => looksCut(text) || looksBroken(text);
  if (raw && bad(raw)) {
    const broken = looksBroken(raw);
    console.warn(
      `[ia] resposta ${broken ? "quebrada" : "cortada"}: ${JSON.stringify(raw.slice(0, 200))}`,
    );
    const retry = await chat({
      system,
      messages,
      tools,
      temperature: 0.6,
      maxTokens: 1024,
      deadline,
    }).catch(() => null);
    const closeMarker = CLOSE_MARKER.test(raw) ? "\n[[ENCERRAR]]" : "";
    if (retry && !retry.calls.length && retry.text && !bad(retry.text)) {
      raw = retry.text;
    } else {
      const confirmation = bookingConfirmation(toolCalls);
      if (confirmation) raw = confirmation + closeMarker;
      else if (broken) raw = "";
    }
  }

  if (!raw) {
    throw new AiError(
      "A IA não conseguiu concluir a resposta. Tente novamente.",
    );
  }
  const reply = parseReply(raw, context.images, allowedUrls(context));
  // Confere o dia da semana de toda data escrita na resposta (a IA às vezes erra).
  reply.text = fixWeekdays(reply.text);
  // A assistente avisou que encerra o atendimento: marca a conversa (o job encerra depois).
  if (reply.close && closing) {
    const result = await callCloseTool(closing);
    toolCalls.push({ name: "encerrar_atendimento", args: {}, result });
  }
  return { ...reply, toolCalls };
}

/** "Pronto! Ficou marcado para sexta-feira, 04/12, às 14:00 com ..." do último agendamento feito. */
export function bookingConfirmation(calls: ToolCall[]) {
  const booked = calls.findLast(
    (c) => c.name === "criar_agendamento" && c.result.ok === true,
  );
  if (!booked) return null;
  const when = String(booked.result.data_hora ?? booked.args.data_hora ?? "");
  const day = weekdayLabel(when);
  const time = /T(\d{2}:\d{2})/.exec(when)?.[1];
  if (!day || !time) return null;
  const who = String(
    booked.result.profissional || booked.args.profissional || "",
  );
  // Remarcação (o antigo foi cancelado depois do novo): diz que foi remarcado.
  const moved = calls
    .slice(calls.indexOf(booked) + 1)
    .some((c) => c.name === "cancelar_agendamento" && c.result.ok === true);
  if (moved) {
    return `Pronto! Seu horário foi remarcado para ${day}, às ${time}${who ? ` com ${who}` : ""}, e o anterior foi cancelado. Se precisar de algo, é só me chamar.`;
  }
  return `Pronto! Seu horário ficou marcado para ${day}, às ${time}${who ? ` com ${who}` : ""}. Se precisar de algo, é só me chamar.`;
}

export type Classification = {
  reason: string | null;
  status: "concluida" | "abandonada";
  summary: string;
  /** Dia que a própria pessoa pediu para ser procurada de novo (AAAA-MM-DD), se pediu. */
  followUpDate: string | null;
  /** O interesse principal, em poucas palavras ("avaliação de botox"). */
  topic: string;
};

/**
 * Classifica uma conversa encerrada: o motivo do contato (um dos cadastrados pela clínica, ou
 * null) e se ela foi concluída ou abandonada, com um resumo curto. Usado ao encerrar conversas,
 * nunca durante o atendimento.
 */
export async function classifyConversation({
  reasons,
  messages,
  today,
}: {
  reasons: { name: string; description: string }[];
  messages: { role: "user" | "model" | "staff"; content: string }[];
  /** Hoje em Brasília (AAAA-MM-DD), para entender "semana que vem". */
  today: string;
}): Promise<Classification> {
  const who = { user: "Paciente", model: "Assistente", staff: "Equipe" };
  const transcript = messages
    .map((m) => `${who[m.role]}: ${m.content}`)
    .join("\n")
    .slice(-12_000); // conversas muito longas: o final é o que decide o desfecho
  const reasonList = reasons.length
    ? reasons
        .map((r) => `- "${r.name}": ${r.description || "sem descrição"}`)
        .join("\n")
    : null;

  const prompt = [
    "Você analisa uma conversa encerrada entre uma clínica e um paciente por mensagem (WhatsApp ou Instagram).",
    "",
    "Definições de status:",
    '- "concluida": a dúvida foi respondida, um agendamento foi encaminhado ou confirmado, ou a conversa chegou a um fim natural.',
    '- "abandonada": o paciente parou de responder no meio, pediu atendimento humano sem resolução, ou a clínica não conseguiu ajudar.',
    "",
    reasonList
      ? `Motivos de contato possíveis (escolha o que melhor descreve, com o nome exato, ou null se nenhum combinar):\n${reasonList}`
      : "Não há motivos cadastrados: use null em motivo.",
    "",
    "O resumo tem até 20 palavras, em português.",
    "",
    `Hoje é ${today}. Em "retorno", se o paciente pediu para a clínica procurá-lo de novo mais tarde ("me chama mês que vem", "depois do dia 10 eu vejo"), informe o dia no formato AAAA-MM-DD (para um período, o primeiro dia útil dele); senão, null.`,
    'Em "assunto", o interesse principal do paciente em até 6 palavras (ex.: "avaliação de botox"), ou "" se não houver.',
    "",
    "Conversa:",
    transcript,
  ].join("\n");

  const text = await generateJson({
    prompt,
    temperature: 0,
    maxTokens: 320,
    use: "chat",
    label: "classificação",
    failure: "Não foi possível classificar a conversa agora.",
    schema: {
      type: "object",
      properties: {
        motivo: { type: ["string", "null"] },
        status: { type: "string", enum: ["concluida", "abandonada"] },
        resumo: { type: "string" },
        retorno: { type: ["string", "null"] },
        assunto: { type: "string" },
      },
      required: ["motivo", "status", "resumo", "retorno", "assunto"],
    },
  });

  let parsed: {
    motivo?: unknown;
    status?: unknown;
    resumo?: unknown;
    retorno?: unknown;
    assunto?: unknown;
  };
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new AiError("A classificação veio num formato inesperado.");
  }
  if (parsed.status !== "concluida" && parsed.status !== "abandonada") {
    throw new AiError("A classificação veio num formato inesperado.");
  }
  const wanted = String(parsed.motivo ?? "")
    .trim()
    .toLowerCase();
  const reason =
    reasons.find((r) => r.name.trim().toLowerCase() === wanted)?.name ?? null;
  return {
    reason,
    status: parsed.status,
    summary: String(parsed.resumo ?? "").slice(0, 500),
    followUpDate:
      typeof parsed.retorno === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(parsed.retorno)
        ? parsed.retorno
        : null,
    topic: String(parsed.assunto ?? "")
      .trim()
      .slice(0, 80),
  };
}
