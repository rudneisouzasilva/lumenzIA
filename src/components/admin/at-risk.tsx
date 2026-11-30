import Link from "next/link";
import { ArrowRight, CircleAlert } from "lucide-react";

import type { ClientRow } from "@/lib/admin/clinics";
import { formatDate, formatPhone } from "@/lib/format";

/** Fora do componente: o horário de agora não é parte da renderização. */
const currentTime = () => Date.now();

const DAY = 86_400_000;

/** A partir de quantos dias sem abrir o painel a clínica entra nos alertas. */
const PANEL_IDLE_DAYS = 14;

type Row = ClientRow;
type Risk = { label: string; weight: number };

/**
 * Por que vale ligar para esta clínica agora, do mais urgente para o menos. Vazio = tudo certo.
 * Mesmos dados da tabela de clientes (admin_clinics, mais canais e agenda), sem consulta extra.
 */
export function clinicRisks(r: Row, now = currentTime()): Risk[] {
  const risks: Risk[] = [];
  const end = r.current_period_end ? Date.parse(r.current_period_end) : 0;
  const daysLeft = Math.ceil((end - now) / DAY);

  if (r.access === "tolerancia")
    risks.push({ label: "Pagamento recusado", weight: 100 });
  if (r.access === "vencida")
    risks.push({ label: "Assinatura vencida", weight: 90 });
  if (r.access === "sem" && now - Date.parse(r.created_at) < 30 * DAY)
    risks.push({ label: "Cadastrou e não assinou", weight: 40 });
  if (r.access !== "ativa") return risks;

  if (r.is_grant && daysLeft <= 7)
    risks.push({
      label: `Cortesia termina ${daysLeft <= 1 ? "amanhã" : `em ${daysLeft} dias`} (${formatDate(r.current_period_end!)})`,
      weight: 80,
    });
  if (!r.is_grant && r.subscription_status === "cancelled")
    risks.push({
      label: `Cancelou a renovação, acesso até ${formatDate(r.current_period_end!)}`,
      weight: 85,
    });
  const quota = r.message_quota ?? 0;
  const used = r.messages_used ?? 0;
  if (quota && used >= quota)
    risks.push({ label: "Mensagens do plano acabaram", weight: 75 });
  else if (quota && used >= quota * 0.8)
    risks.push({
      label: `${Math.round((used / quota) * 100)}% da cota usada`,
      weight: 60,
    });
  if (r.whatsappLostAt)
    risks.push({
      label: `WhatsApp desconectou (${formatDate(r.whatsappLostAt)}), precisa conectar de novo`,
      weight: 95,
    });
  if (!r.whatsapp_phone_number_id)
    risks.push({ label: "WhatsApp não conectado", weight: 50 });
  else {
    const last = r.last_message_at ? Date.parse(r.last_message_at) : 0;
    const idle = Math.floor((now - last) / DAY);
    if (idle >= 3)
      risks.push({
        label: last
          ? `Sem mensagens há ${idle} dias`
          : "Nenhuma mensagem ainda",
        weight: 55,
      });
  }
  if (!r.is_active) risks.push({ label: "Assistente desligada", weight: 45 });
  // Quem não abre o painel não vê conversas, funil nem retomadas: aproveita pouco o sistema.
  const panel = r.last_panel_access ? Date.parse(r.last_panel_access) : 0;
  const panelIdle = Math.floor((now - panel) / DAY);
  if (!panel && now - Date.parse(r.created_at) >= 3 * DAY)
    risks.push({ label: "Ninguém da clínica entrou no painel", weight: 52 });
  else if (panel && panelIdle >= PANEL_IDLE_DAYS)
    risks.push({
      label: `Ninguém entra no painel há ${panelIdle} dias`,
      weight: 52,
    });
  // A clínica tira mais proveito do plano usando tudo: vale ajudar a conectar o que falta.
  if (!r.agenda) risks.push({ label: "Agenda não conectada", weight: 35 });
  else if (!r.agendaEnabled)
    risks.push({
      label: "Agenda conectada, mas a assistente não usa",
      weight: 35,
    });
  if (r.instagramDropped && !r.instagram)
    risks.push({
      label: "Instagram desconectou, precisa conectar de novo",
      weight: 70,
    });
  else if (!r.instagram)
    risks.push({ label: "Instagram não conectado", weight: 30 });
  else if (r.instagramExpiring)
    risks.push({ label: "Conexão do Instagram perto de vencer", weight: 65 });
  return risks.sort((a, b) => b.weight - a.weight);
}

export function AtRiskList({ rows }: { rows: Row[] }) {
  const now = currentTime();
  const list = rows
    .map((r) => ({ r, risks: clinicRisks(r, now) }))
    .filter((x) => x.risks.length)
    .sort((a, b) => b.risks[0].weight - a.risks[0].weight);

  return (
    <section className="rounded-2xl border bg-card p-5 shadow-xs">
      <div className="flex items-center gap-2">
        <CircleAlert className="size-5 text-glow" />
        <h2 className="font-display text-lg font-semibold">
          Clínicas em risco
        </h2>
        <span className="text-sm text-muted-foreground">({list.length})</span>
      </div>
      {list.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Nenhuma clínica precisa de atenção agora.
        </p>
      ) : (
        <ul className="mt-3 divide-y">
          {list.map(({ r, risks }) => (
            <li key={r.id}>
              <Link
                href={`/admin/clinicas/${r.id}`}
                className="group flex flex-wrap items-center gap-x-4 gap-y-1 py-3 text-sm"
              >
                <span className="min-w-0 font-medium">{r.name}</span>
                <span className="flex flex-wrap gap-1.5">
                  {risks.map((k) => (
                    <span
                      key={k.label}
                      className={
                        k.weight >= 75
                          ? "rounded-full bg-destructive/10 px-2 py-0.5 text-xs text-destructive"
                          : "rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
                      }
                    >
                      {k.label}
                    </span>
                  ))}
                </span>
                <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
                  {r.owner_phone ? formatPhone(r.owner_phone) : r.owner_email}
                  <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
