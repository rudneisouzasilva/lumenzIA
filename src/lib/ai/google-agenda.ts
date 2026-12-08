import "server-only";

import { parsePatientData, patientDataLines } from "@/lib/booking-fields";
import { calendarApi, GoogleError } from "@/lib/google/client";
import { createAdminClient } from "@/lib/supabase/admin";

import {
  brasiliaToUtc,
  daySlotsToShow,
  durationFor,
  utcToBrasilia,
  wantedTime,
  type AgendaResult,
  type Integration,
} from "./agenda";
import { nationalHolidayOn } from "./holidays";
import { isClosedOn, type Closure } from "./closures";

/**
 * As ações da agenda no modo "google": a clínica conectou as próprias contas e escolheu uma agenda
 * por profissional (e uma principal). Os eventos seguem o mesmo formato da conta de serviço:
 * título "Procedimento - Nome" e "Telefone: 5541999999999." na descrição. O id que a IA vê é
 * "{agenda}::{evento}", para saber em qual agenda cancelar.
 */

type Target = {
  accountId: string;
  calendarId: string;
  professional: string | null;
};

export type Clinic = {
  work_days: number[];
  work_hours_start: string | null;
  work_hours_end: string | null;
  works_on_holidays: boolean;
  closures?: Closure[] | null;
};

const SLOT_STEP_MINUTES = 30;
const MAX_DAYS = 14;
const SLOTS_PER_DAY = 4;
const MAX_SLOTS = 12;
const MAX_SLOTS_ONE_DAY = 24;
const MIN_NOTICE_MS = 60 * 60_000;
const LOOKAHEAD_DAYS = 180;
const DEFAULT_DAYS = [1, 2, 3, 4, 5, 6];
const TZ = "America/Sao_Paulo";

const text = (v: unknown) => (v == null ? "" : String(v).trim());
const digits = (v: unknown) => text(v).replace(/\D/g, "");

/** As agendas da clínica: a de cada profissional e a principal (sem profissional). */
async function loadTargets(integration: Integration) {
  const admin = createAdminClient();
  const [{ data: professionals }, { data: clinic }, { data: accounts }] =
    await Promise.all([
      admin
        .from("professionals")
        .select("name, google_account_id, google_calendar_id")
        .eq("clinic_id", integration.clinic_id)
        .order("sort_order")
        .throwOnError(),
      admin
        .from("clinics")
        .select(
          "work_days, work_hours_start, work_hours_end, works_on_holidays, clinic_closures(starts_on, ends_on, note)",
        )
        .eq("id", integration.clinic_id)
        .single()
        .throwOnError(),
      admin
        .from("google_accounts")
        .select("id")
        .eq("clinic_id", integration.clinic_id)
        .eq("status", "ativo")
        .throwOnError(),
    ]);
  const active = new Set(accounts.map((a) => a.id));
  const targets: Target[] = professionals
    .filter(
      (p) =>
        p.google_account_id &&
        p.google_calendar_id &&
        active.has(p.google_account_id),
    )
    .map((p) => ({
      accountId: p.google_account_id!,
      calendarId: p.google_calendar_id!,
      professional: p.name,
    }));
  const main =
    integration.google_account_id &&
    integration.google_calendar_id &&
    active.has(integration.google_account_id)
      ? {
          accountId: integration.google_account_id,
          calendarId: integration.google_calendar_id,
          professional: null,
        }
      : null;
  // Agendas escolhidas cuja conta caiu: a assistente avisa que precisa reconectar.
  const disconnected =
    professionals.some(
      (p) =>
        p.google_account_id &&
        p.google_calendar_id &&
        !active.has(p.google_account_id),
    ) ||
    Boolean(
      integration.google_account_id &&
      integration.google_calendar_id &&
      !active.has(integration.google_account_id),
    );
  return {
    targets,
    main,
    clinic: { ...clinic, closures: clinic.clinic_closures } as Clinic,
    disconnected,
  };
}

const RECONNECT =
  "A conta do Google da clínica precisa ser conectada de novo. Diga que a equipe vai confirmar o horário.";

/** As agendas onde procurar: a do profissional pedido, ou todas. */
function pick(
  { targets, main, disconnected }: Awaited<ReturnType<typeof loadTargets>>,
  professional: unknown,
): Target[] | { erro: string } {
  if (disconnected && !targets.length && !main) return { erro: RECONNECT };
  const wanted = text(professional).toLowerCase();
  if (wanted) {
    const found = targets.find(
      (t) => t.professional!.trim().toLowerCase() === wanted,
    );
    if (found) return [found];
    if (main) return [main];
    if (disconnected) return { erro: RECONNECT };
    return {
      erro: `Não há agenda do Google escolhida para "${text(professional)}". Use o nome exato de um dos profissionais cadastrados.`,
    };
  }
  const all = main ? [...targets, main] : targets;
  if (!all.length) {
    return {
      erro: "A clínica ainda não escolheu as agendas do Google para a assistente usar.",
    };
  }
  return all;
}

const eventPath = (calendarId: string, eventId = "") =>
  `calendars/${encodeURIComponent(calendarId)}/events${eventId ? `/${encodeURIComponent(eventId)}` : ""}`;

type GoogleEvent = {
  id: string;
  summary?: string;
  description?: string;
  status?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  extendedProperties?: { private?: Record<string, string> };
};

/** Opções da aba Testar: eventos de teste levam [TESTE] no título e uma marca privada. */
type Options = { test?: boolean };

const TEST_PREFIX = "[TESTE] ";
const isTestEvent = (ev: GoogleEvent) =>
  ev.extendedProperties?.private?.lumenzia_teste === "1";

function toItem(target: Target, ev: GoogleEvent) {
  const summary = text(ev.summary).replace(TEST_PREFIX, "");
  const sep = summary.indexOf(" - ");
  const phone = /Telefone:\s*([^\s.]+)/.exec(text(ev.description));
  const start = ev.start?.dateTime;
  return {
    id: `${target.calendarId}::${ev.id}`,
    nome_paciente: sep === -1 ? summary : summary.slice(sep + 3),
    procedimento: sep === -1 ? "" : summary.slice(0, sep),
    telefone: phone?.[1]?.replace(/\D/g, "") ?? "",
    profissional: target.professional ?? "",
    data_hora: start ? utcToBrasilia(new Date(start)) : null,
  };
}

/** O evento é deste telefone? (o mesmo DDD e número, com ou sem o 55 e o nono dígito) */
function samePhone(a: string, b: string) {
  const key = (s: string) => {
    const local = s.length >= 12 && s.startsWith("55") ? s.slice(2) : s;
    return local.length >= 10 ? local.slice(0, 2) + local.slice(-8) : local;
  };
  if (!a || !b) return false;
  return key(a) === key(b);
}

async function listEvents(
  target: Target,
  from: Date,
  to: Date,
  query?: Record<string, string>,
) {
  const res = await calendarApi<{ items?: GoogleEvent[] }>(
    target.accountId,
    eventPath(target.calendarId),
    {
      query: {
        timeMin: from.toISOString(),
        timeMax: to.toISOString(),
        singleEvents: "true",
        orderBy: "startTime",
        maxResults: "250",
        ...query,
      },
    },
  );
  return (res.items ?? []).filter(
    (ev) => ev.status !== "cancelled" && ev.start?.dateTime,
  );
}

/** Horários ocupados de várias agendas, agrupando por conta (uma chamada por conta). */
async function busyTimes(targets: Target[], from: Date, to: Date) {
  const busy = new Map<string, { start: number; end: number }[]>();
  const byAccount = new Map<string, Target[]>();
  for (const t of targets) {
    byAccount.set(t.accountId, [...(byAccount.get(t.accountId) ?? []), t]);
  }
  for (const [accountId, list] of byAccount) {
    const res = await calendarApi<{
      calendars?: Record<
        string,
        { busy?: { start: string; end: string }[]; errors?: unknown[] }
      >;
    }>(accountId, "freeBusy", {
      method: "POST",
      body: {
        timeMin: from.toISOString(),
        timeMax: to.toISOString(),
        timeZone: TZ,
        items: list.map((t) => ({ id: t.calendarId })),
      },
    });
    for (const t of list) {
      const cal = res.calendars?.[t.calendarId];
      if (cal?.errors?.length) {
        throw new GoogleError(`sem acesso à agenda ${t.calendarId}`, 403);
      }
      busy.set(
        t.calendarId,
        (cal?.busy ?? []).map((b) => ({
          start: Date.parse(b.start),
          end: Date.parse(b.end),
        })),
      );
    }
  }
  return busy;
}

/** Os dias (AAAA-MM-DD) entre duas datas, no máximo MAX_DAYS. */
function days(from: string, to: string) {
  const out: string[] = [];
  const start = new Date(`${from}T12:00:00Z`);
  const end = new Date(`${to}T12:00:00Z`);
  for (
    let d = start;
    d <= end && out.length < MAX_DAYS;
    d = new Date(d.getTime() + 86_400_000)
  ) {
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

/** Os horários de início possíveis de um dia, pelo expediente da clínica. */
function daySlots(day: string, clinic: Clinic, minutes: number) {
  const noon = new Date(`${day}T15:00:00Z`); // meio-dia em Brasília
  const weekday = ((noon.getUTCDay() + 6) % 7) + 1;
  const workDays = clinic.work_days.length ? clinic.work_days : DEFAULT_DAYS;
  if (!workDays.includes(weekday)) return [];
  if (!clinic.works_on_holidays && nationalHolidayOn(noon)) return [];
  if (isClosedOn(day, clinic)) return [];
  const open = brasiliaToUtc(
    `${day}T${(clinic.work_hours_start ?? "09:00").slice(0, 5)}`,
  )!;
  const close = brasiliaToUtc(
    `${day}T${(clinic.work_hours_end ?? "18:00").slice(0, 5)}`,
  )!;
  const slots: Date[] = [];
  for (
    let t = open.getTime();
    t + minutes * 60_000 <= close.getTime();
    t += SLOT_STEP_MINUTES * 60_000
  ) {
    slots.push(new Date(t));
  }
  return slots;
}

/**
 * O agendamento cabe no expediente da clínica (dia de atendimento, sem feriado, entre a abertura
 * e o fechamento)? Trava contra a IA marcar direto um horário que nunca foi oferecido
 * ("domingo às 3 da manhã"), sem depender do modelo ter consultado a disponibilidade antes.
 */
export function withinOpeningHours(
  start: Date,
  minutes: number,
  clinic: Clinic,
) {
  const day = utcToBrasilia(start).slice(0, 10);
  const slots = daySlots(day, clinic, minutes);
  if (!slots.length) return false;
  const close = brasiliaToUtc(
    `${day}T${(clinic.work_hours_end ?? "18:00").slice(0, 5)}`,
  )!;
  return (
    start.getTime() >= slots[0].getTime() &&
    start.getTime() + minutes * 60_000 <= close.getTime()
  );
}

const overlaps = (
  busy: { start: number; end: number }[],
  start: number,
  end: number,
) => busy.some((b) => b.start < end && b.end > start);

async function availability(
  loaded: Awaited<ReturnType<typeof loadTargets>>,
  services: { name: string; duration_minutes: number }[],
  params: Record<string, unknown>,
): Promise<AgendaResult> {
  const chosen = pick(loaded, params.profissional);
  if ("erro" in chosen) return chosen;
  const from = text(params.data_inicio).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) {
    return { erro: "Informe data_inicio no formato AAAA-MM-DD." };
  }
  const toParam = text(params.data_fim).slice(0, 10);
  const to = /^\d{4}-\d{2}-\d{2}$/.test(toParam)
    ? toParam
    : new Date(Date.parse(`${from}T12:00:00Z`) + 6 * 86_400_000)
        .toISOString()
        .slice(0, 10);
  const minutes = durationFor(services, params.procedimento);
  const list = days(from, to);
  if (!list.length) return { erro: "Período inválido." };

  const rangeStart = brasiliaToUtc(`${list[0]}T00:00`)!;
  const rangeEnd = brasiliaToUtc(`${list[list.length - 1]}T23:59`)!;
  const busy = await busyTimes(chosen, rangeStart, rangeEnd);
  const earliest = Date.now() + MIN_NOTICE_MS;

  const wanted = wantedTime(params);
  const single = list.length === 1;
  const perDayLimit = single ? MAX_SLOTS_ONE_DAY : SLOTS_PER_DAY;
  const maxSlots = single ? MAX_SLOTS_ONE_DAY : MAX_SLOTS;
  const wantedAt = wanted
    ? brasiliaToUtc(`${list[0]}T${wanted}`)!.getTime()
    : 0;
  let wantedFree = false;

  const free: { profissional: string; data_hora: string }[] = [];
  for (const target of chosen) {
    const taken = busy.get(target.calendarId) ?? [];
    let count = 0;
    for (const day of list) {
      const open = daySlots(day, loaded.clinic, minutes).filter((slot) => {
        const start = slot.getTime();
        return (
          start >= earliest && !overlaps(taken, start, start + minutes * 60_000)
        );
      });
      if (wanted && open.some((slot) => slot.getTime() === wantedAt)) {
        wantedFree = true;
      }
      for (const slot of daySlotsToShow(
        day,
        open,
        Math.min(perDayLimit, maxSlots - count),
        wanted,
      )) {
        free.push({
          profissional: target.professional ?? "",
          data_hora: utcToBrasilia(slot),
        });
        count++;
      }
      if (count >= maxSlots) break;
    }
  }
  return {
    duracao_minutos: minutes,
    ...(wanted
      ? {
          horario_pedido: `${list[0]}T${wanted}`,
          horario_pedido_livre: wantedFree,
        }
      : {}),
    horarios_livres: free,
    ...(free.length
      ? {}
      : { aviso: "Nenhum horário livre neste período. Ofereça outras datas." }),
  };
}

async function create(
  loaded: Awaited<ReturnType<typeof loadTargets>>,
  services: { name: string; duration_minutes: number }[],
  params: Record<string, unknown>,
  opts: Options = {},
): Promise<AgendaResult> {
  const chosen = pick(loaded, params.profissional);
  if ("erro" in chosen) return chosen;
  const target = chosen[0];
  const start = brasiliaToUtc(params.data_hora);
  if (!start) return { erro: "Informe data_hora no formato AAAA-MM-DDTHH:mm." };
  if (start.getTime() < Date.now()) {
    return { erro: "Este horário já passou." };
  }
  const minutes = durationFor(services, params.procedimento);
  if (!withinOpeningHours(start, minutes, loaded.clinic)) {
    return {
      erro: "Este horário está fora do expediente da clínica (dia fechado, feriado, fechamento da clínica ou fora do horário de atendimento). Consulte a disponibilidade e ofereça um dos horários livres.",
    };
  }
  const end = new Date(start.getTime() + minutes * 60_000);
  const busy = await busyTimes([target], start, end);
  if (
    overlaps(busy.get(target.calendarId) ?? [], start.getTime(), end.getTime())
  ) {
    return {
      erro: "Este horário acabou de ser ocupado. Consulte a disponibilidade de novo e ofereça outro.",
    };
  }

  const phone = digits(params.telefone);
  const notes = text(params.observacoes);
  const event = await calendarApi<GoogleEvent>(
    target.accountId,
    eventPath(target.calendarId),
    {
      method: "POST",
      body: {
        summary: `${opts.test ? TEST_PREFIX : ""}${text(params.procedimento) || "Atendimento"} - ${text(params.nome_paciente)}`,
        description: [
          `Telefone: ${phone}.`,
          ...patientDataLines(parsePatientData(params)).map(
            ([label, value]) => `${label}: ${value}`,
          ),
          notes ? `Observações: ${notes}` : "",
          opts.test
            ? "Teste feito no painel da LumenzIA (aba Testar). Não gera lembrete."
            : "Agendado pela assistente LumenzIA.",
        ]
          .filter(Boolean)
          .join("\n"),
        start: { dateTime: start.toISOString(), timeZone: TZ },
        end: { dateTime: end.toISOString(), timeZone: TZ },
        extendedProperties: {
          private: {
            lumenzia: "1",
            telefone: phone,
            ...(opts.test ? { lumenzia_teste: "1" } : {}),
          },
        },
      },
    },
  );
  return {
    ok: true,
    id: `${target.calendarId}::${event.id}`,
    data_hora: utcToBrasilia(start),
    duracao_minutos: minutes,
    profissional: target.professional ?? "",
  };
}

async function find(
  loaded: Awaited<ReturnType<typeof loadTargets>>,
  params: Record<string, unknown>,
  opts: Options = {},
) {
  const chosen = pick(loaded, params.profissional);
  if ("erro" in chosen) return chosen;
  const phone = digits(params.telefone);
  if (!phone) return { erro: "Telefone não informado." };
  const now = new Date();
  const until = new Date(now.getTime() + LOOKAHEAD_DAYS * 86_400_000);
  const found: ReturnType<typeof toItem>[] = [];
  for (const target of chosen) {
    // Os eventos criados pela assistente guardam o telefone; os criados à mão, só no texto.
    const [tagged, typed] = await Promise.all([
      listEvents(target, now, until, {
        privateExtendedProperty: `telefone=${phone}`,
      }),
      listEvents(target, now, until, { q: phone }),
    ]);
    const seen = new Set<string>();
    for (const ev of [...tagged, ...typed]) {
      if (seen.has(ev.id)) continue;
      seen.add(ev.id);
      // No teste, só os eventos de teste: nunca mexe numa consulta de verdade.
      if (opts.test && !isTestEvent(ev)) continue;
      const item = toItem(target, ev);
      if (samePhone(item.telefone, phone)) found.push(item);
    }
    found.sort((a, b) => (a.data_hora ?? "").localeCompare(b.data_hora ?? ""));
  }
  return found;
}

async function cancel(
  loaded: Awaited<ReturnType<typeof loadTargets>>,
  params: Record<string, unknown>,
  opts: Options = {},
): Promise<AgendaResult> {
  const phone = digits(params.telefone);
  const all = [...loaded.targets, ...(loaded.main ? [loaded.main] : [])];
  let calendarId: string;
  let eventId: string;
  const ref = text(params.agendamento_id);
  if (ref.includes("::")) {
    [calendarId, eventId] = [
      ref.slice(0, ref.lastIndexOf("::")),
      ref.slice(ref.lastIndexOf("::") + 2),
    ];
  } else {
    const list = await find(loaded, params, opts);
    if (!Array.isArray(list)) return list;
    const next = list.find((i) => !ref || i.id.endsWith(`::${ref}`)) ?? null;
    if (!next)
      return { erro: "Não encontrei um agendamento futuro deste contato." };
    [calendarId, eventId] = [
      next.id.slice(0, next.id.lastIndexOf("::")),
      next.id.slice(next.id.lastIndexOf("::") + 2),
    ];
  }
  const target = all.find((t) => t.calendarId === calendarId);
  if (!target)
    return { erro: "Este agendamento não é de uma agenda da clínica." };

  // Só cancela o agendamento da própria pessoa.
  const event = await calendarApi<GoogleEvent>(
    target.accountId,
    eventPath(calendarId, eventId),
  );
  if (!samePhone(toItem(target, event).telefone, phone)) {
    return { erro: "Este agendamento não é deste contato." };
  }
  if (opts.test && !isTestEvent(event)) {
    return { erro: "No teste, só dá para cancelar agendamentos de teste." };
  }
  await calendarApi(target.accountId, eventPath(calendarId, eventId), {
    method: "DELETE",
  });
  return { ok: true, cancelado: `${calendarId}::${eventId}` };
}

async function listRange(
  loaded: Awaited<ReturnType<typeof loadTargets>>,
  params: Record<string, unknown>,
): Promise<AgendaResult> {
  const from = brasiliaToUtc(`${text(params.data_inicio).slice(0, 10)}T00:00`);
  const to = brasiliaToUtc(`${text(params.data_fim).slice(0, 10)}T23:59`);
  if (!from || !to) return { erro: "Período inválido." };
  const all = [...loaded.targets, ...(loaded.main ? [loaded.main] : [])];
  const agendamentos: ReturnType<typeof toItem>[] = [];
  for (const target of all) {
    for (const ev of await listEvents(target, from, to)) {
      // Eventos de teste da aba Testar não viram lembrete.
      if (isTestEvent(ev)) continue;
      const item = toItem(target, ev);
      // Compromissos sem telefone (reunião, bloqueio) não são de paciente.
      if (item.telefone) agendamentos.push(item);
    }
  }
  return { agendamentos };
}

/** Executa uma ação da agenda no Google. Nunca lança erro: devolve { erro }. */
export async function callGoogleAgenda(
  integration: Integration,
  services: { name: string; duration_minutes: number }[],
  action: string,
  params: Record<string, unknown>,
  opts: Options = {},
): Promise<AgendaResult> {
  try {
    const loaded = await loadTargets(integration);
    switch (action) {
      case "consultar_disponibilidade":
        return await availability(loaded, services, params);
      case "criar_agendamento":
        return await create(loaded, services, params, opts);
      case "consultar_agendamentos": {
        const list = await find(loaded, params, opts);
        return Array.isArray(list) ? { agendamentos: list } : list;
      }
      case "cancelar_agendamento":
        return await cancel(loaded, params, opts);
      case "listar_agendamentos":
        return await listRange(loaded, params);
      default:
        return { erro: `Ação de agenda desconhecida: ${action}` };
    }
  } catch (e) {
    console.error(`[google agenda] ${action}:`, (e as Error).message);
    if (e instanceof GoogleError && e.status === 401) {
      return { erro: RECONNECT };
    }
    return {
      erro: "Não foi possível falar com o Google Agenda agora. Tente novamente em instantes.",
    };
  }
}
