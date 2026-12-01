import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Building2 } from "lucide-react";
import { z } from "zod";

import { AdminNote } from "@/components/admin/admin-note";
import { InternalClinicToggle } from "@/components/admin/internal-clinic";
import { AuditList } from "@/components/admin/audit-list";
import {
  AdminAssistantToggle,
  AdminMediaLimits,
  AdminTestLimit,
  AdminDisconnectButton,
  AgendaForm,
  ClinicTabs,
  DeleteClinicButton,
  TemplatesForm,
  WhatsappTechForm,
} from "@/components/admin/clinic-forms";
import { PanelCard, PanelSkeleton } from "@/components/painel/page";
import { cn } from "@/lib/utils";
import { getAdminContext } from "@/lib/admin/context";
import {
  pickActiveSubscription,
  type SubscriptionRow,
} from "@/lib/billing/subscription";
import {
  formatDateTime,
  formatPhone,
  formatPhoneIfNumber,
  formatPrice,
} from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import { getTestUsage } from "@/lib/test-usage";

export const metadata: Metadata = { title: "Clínica" };

export default function ClinicPage({
  params,
}: PageProps<"/admin/clinicas/[id]">) {
  return (
    <>
      <Link
        href="/admin"
        className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Clientes
      </Link>
      <Suspense fallback={<PanelSkeleton />}>
        <Clinic params={params} />
      </Suspense>
    </>
  );
}

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 86400_000).toISOString();

const ROLE = { owner: "Dona", staff: "Equipe" } as const;
const STATUS = {
  pending: "Aguardando pagamento",
  authorized: "Ativa",
  paused: "Pausada",
  cancelled: "Renovação cancelada",
} as const;

async function Clinic({
  params,
}: Pick<PageProps<"/admin/clinicas/[id]">, "params">) {
  const [{ supabase, areas }, { id }] = await Promise.all([
    getAdminContext("clientes"),
    params,
  ]);
  if (!z.uuid().safeParse(id).success) notFound();

  const [
    clinicRes,
    integrationRes,
    membersRes,
    subsRes,
    auditRes,
    secretsRes,
    convRes,
    elsewhereRes,
    noteRes,
    instagramRes,
    googleRes,
    ceRes,
    testUsage,
    mediaRes,
    linksRes,
  ] = await Promise.all([
    supabase.from("clinics").select("*").eq("id", id).maybeSingle(),
    supabase.from("integrations").select("*").eq("clinic_id", id).maybeSingle(),
    supabase.rpc("admin_clinic_members", { p_clinic_id: id }),
    supabase
      .from("subscriptions")
      .select("*, plans(code, name, message_quota, price_cents)")
      .eq("clinic_id", id)
      .order("created_at", { ascending: false })
      .limit(10),
    supabase
      .from("admin_audit_log")
      .select("id, action, details, created_at, profiles(full_name)")
      .eq("clinic_id", id)
      .order("created_at", { ascending: false })
      .limit(100),
    // Só diz se cada segredo existe; o valor nunca sai do Vault.
    createAdminClient().rpc("clinic_secret_status", { p_clinic_id: id }),
    // Só a contagem: a equipe não lê as conversas (o banco não deixa; migração 0047).
    createAdminClient()
      .from("conversations")
      .select("id", { count: "exact", head: true })
      .eq("clinic_id", id)
      .gte("started_at", daysAgo(30)),
    // Quem também está em outra clínica (o login não é apagado ao excluir esta).
    supabase.from("clinic_members").select("user_id").neq("clinic_id", id),
    supabase
      .from("clinic_admin_notes")
      .select("note, updated_at")
      .eq("clinic_id", id)
      .maybeSingle(),
    supabase
      .from("instagram_accounts")
      .select("username, status, connected_at")
      .eq("clinic_id", id)
      .maybeSingle(),
    supabase
      .from("google_accounts")
      .select("email, status")
      .eq("clinic_id", id)
      .eq("status", "ativo"),
    supabase
      .from("clinica_experts_accounts")
      .select("status, connected_at")
      .eq("clinic_id", id)
      .maybeSingle(),
    getTestUsage(id).catch(() => null),
    supabase.from("images").select("kind").eq("clinic_id", id),
    supabase
      .from("clinic_links")
      .select("id", { count: "exact", head: true })
      .eq("clinic_id", id),
  ]);
  for (const r of [
    clinicRes,
    integrationRes,
    membersRes,
    subsRes,
    auditRes,
    secretsRes,
    elsewhereRes,
    noteRes,
    instagramRes,
    googleRes,
    ceRes,
  ]) {
    if (r.error) throw new Error(r.error.message);
  }
  const clinic = clinicRes.data;
  if (!clinic) notFound();
  const integration = integrationRes.data;
  const secrets = (secretsRes.data ?? {}) as Record<string, boolean>;
  const subs = (subsRes.data ?? []) as (Omit<SubscriptionRow, "plans"> & {
    plans:
      (NonNullable<SubscriptionRow["plans"]> & { price_cents: number }) | null;
  })[];
  const active = pickActiveSubscription(subs as SubscriptionRow[]);
  const current = active ? subs.find((s) => s.id === active.id)! : subs[0];
  const connected = Boolean(clinic.whatsapp_phone_number_id);
  const inOtherClinic = new Set(elsewhereRes.data!.map((m) => m.user_id));

  const note = noteRes.data;
  const instagram =
    instagramRes.data?.status === "ativo" ? instagramRes.data : null;
  const googleEmails = googleRes.data!.map((g) => g.email).filter(Boolean);
  const agenda =
    googleRes.data!.length > 0
      ? `Google Agenda${googleEmails.length ? ` (${googleEmails.join(", ")})` : ""}`
      : ceRes.data?.status === "ativo"
        ? "Clínica Experts"
        : (integration?.mode === "webhook" && integration.webhook_url) ||
            (integration?.mode === "custom" && integration.actions_config)
          ? `Agenda sob medida${integration.provider_name ? ` (${integration.provider_name})` : ""}`
          : null;
  const overview = (
    <div className="grid gap-6 lg:grid-cols-2">
      <PanelCard title="Nota interna" className="lg:col-span-2">
        <AdminNote
          clinicId={clinic.id}
          initial={note?.note ?? ""}
          updated={note ? formatDateTime(note.updated_at) : null}
        />
      </PanelCard>
      <PanelCard title="Assinatura">
        {current ? (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <Item label="Plano">
              {current.plans?.name ?? "—"}
              {current.plans?.price_cents != null &&
                ` · ${formatPrice(current.plans.price_cents)}/mês`}
            </Item>
            <Item label="Situação">
              {!active
                ? "Vencida"
                : current.is_grant
                  ? "Acesso liberado pela equipe"
                  : STATUS[current.status]}
            </Item>
            <Item label={current.is_grant ? "Acesso até" : "Período pago até"}>
              {current.current_period_end
                ? formatDateTime(current.current_period_end)
                : "—"}
            </Item>
            <Item label="Tolerância até">
              {current.grace_until ? formatDateTime(current.grace_until) : "—"}
            </Item>
            <Item label="Respostas da IA no ciclo">
              {current.messages_used_this_period} /{" "}
              {current.plans?.message_quota ?? "—"}
            </Item>
            <Item label="Conversas (30 dias)">{convRes.count ?? 0}</Item>
            {current.is_grant ? (
              <Item label="Liberado">
                <Link
                  href="/admin/cupons#cortesias"
                  className="hover:underline"
                >
                  {current.grant_note || "Sem cobrança"}
                </Link>
              </Item>
            ) : (
              <Item label="Mercado Pago">
                <span className="font-mono text-xs break-all">
                  {current.mp_preapproval_id ?? "—"}
                </span>
              </Item>
            )}
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">Nenhuma assinatura.</p>
        )}
        {testUsage && (
          <div className="mt-4 border-t pt-4 text-sm">
            <AdminTestLimit
              key={testUsage.limit}
              clinicId={clinic.id}
              limit={testUsage.limit}
              used={testUsage.used}
            />
          </div>
        )}
        <div className="mt-4 border-t pt-4 text-sm">
          <AdminMediaLimits
            key={`${clinic.photo_limit}-${clinic.video_limit}-${clinic.link_limit}`}
            clinicId={clinic.id}
            limits={clinic}
            used={{
              photo: (mediaRes.data ?? []).filter((m) => m.kind !== "video")
                .length,
              video: (mediaRes.data ?? []).filter((m) => m.kind === "video")
                .length,
              link: linksRes.count ?? 0,
            }}
          />
        </div>
      </PanelCard>

      <PanelCard title="Canais, agenda e assistente">
        <div className="flex items-start justify-between gap-4">
          <div className="text-sm">
            <p className="text-muted-foreground">WhatsApp</p>
            <p className="font-medium">
              {connected
                ? clinic.whatsapp_display_phone
                  ? formatPhoneIfNumber(clinic.whatsapp_display_phone)
                  : clinic.whatsapp_phone_number_id
                : "Não conectado"}
            </p>
            <p className="text-muted-foreground">
              {connected
                ? [
                    clinic.whatsapp_verified_name,
                    clinic.whatsapp_connected_at &&
                      `conectado em ${formatDateTime(clinic.whatsapp_connected_at)}`,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "Conectado"
                : "A clínica conecta pelo menu WhatsApp do painel."}
            </p>
          </div>
          <AdminAssistantToggle
            clinicId={clinic.id}
            active={clinic.is_active}
            connected={connected}
          />
        </div>
        <ul className="mt-4 space-y-1 text-sm text-muted-foreground">
          <li>Token no Vault: {secrets.whatsapp_token ? "sim" : "não"}</li>
          <li>
            PIN de duas etapas: {secrets.whatsapp_pin ? "guardado" : "não"}
          </li>
          {secrets.whatsapp_app_secret && (
            <li>Conectado pelo app da própria clínica</li>
          )}
        </ul>
        <dl className="mt-4 space-y-2 border-t pt-4 text-sm">
          <div>
            <dt className="text-muted-foreground">Instagram</dt>
            <dd
              className={cn(!instagram && "text-amber-700 dark:text-amber-300")}
            >
              {instagram
                ? `${instagram.username ? `@${instagram.username}` : "Conectado"} · conectado em ${formatDateTime(instagram.connected_at)}`
                : "Não conectado. A clínica conecta pelo menu Instagram do painel."}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Agenda</dt>
            <dd
              className={cn(
                !(agenda && integration?.enabled) &&
                  "text-amber-700 dark:text-amber-300",
              )}
            >
              {!agenda
                ? "Não conectada. A clínica conecta pelo menu Agenda do painel."
                : integration?.enabled
                  ? `${agenda} · a assistente usa para ver horários e marcar`
                  : `${agenda} · conectada, mas a assistente não está usando`}
            </dd>
          </div>
        </dl>
        {connected && (
          <div className="mt-4">
            <AdminDisconnectButton clinicId={clinic.id} />
          </div>
        )}
      </PanelCard>

      <PanelCard title="Pessoas" className="lg:col-span-2">
        <ul className="divide-y text-sm">
          {membersRes.data!.map((m) => (
            <li
              key={m.user_id}
              className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3"
            >
              <span className="font-medium">{m.full_name || "Sem nome"}</span>
              <span className="text-muted-foreground">{m.email}</span>
              {m.phone && (
                <span className="text-muted-foreground">
                  {formatPhone(m.phone)}
                </span>
              )}
              <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-xs">
                {ROLE[m.role]}
                {m.is_admin && " · equipe LumenzIA"}
              </span>
              <span className="w-full text-xs text-muted-foreground">
                {m.last_sign_in_at
                  ? `Último acesso ${formatDateTime(m.last_sign_in_at)}`
                  : "Nunca entrou"}
              </span>
            </li>
          ))}
        </ul>
      </PanelCard>

      {(areas.includes("equipe") || clinic.is_internal) && (
        <PanelCard
          title="Clínica interna da LumenzIA"
          className="lg:col-span-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="max-w-prose text-sm text-muted-foreground">
              {clinic.is_internal
                ? "Esta é a clínica do atendimento comercial da LumenzIA: não paga, não tem limite prático de mensagens e fica fora dos números de Clientes, Faturamento e Cortesias. A lista de leads fica no Funil do painel dela."
                : "Para a clínica do atendimento comercial da própria LumenzIA (WhatsApp e Instagram da LumenzIA, com a IA atendendo os leads). Ela passa a ter acesso sem cobrança e sai dos números de Clientes, Faturamento e Cortesias."}
            </p>
            {areas.includes("equipe") && (
              <InternalClinicToggle
                clinicId={clinic.id}
                internal={clinic.is_internal}
              />
            )}
          </div>
        </PanelCard>
      )}

      <PanelCard title="Excluir clínica" className="lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="max-w-prose text-sm text-muted-foreground">
            Para contas de teste ou pedido de exclusão de dados. Apaga a
            clínica, todos os dados dela e o login de quem só está nela. Admins
            da LumenzIA nunca são apagados.
          </p>
          <DeleteClinicButton
            clinicId={clinic.id}
            clinicName={clinic.name}
            people={membersRes.data!.map((m) => ({
              email: m.email,
              keeps: m.is_admin || inOtherClinic.has(m.user_id),
            }))}
          />
        </div>
      </PanelCard>
    </div>
  );

  return (
    <>
      <div className="mb-8 flex gap-4">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary/15 to-glow/15 text-primary ring-1 ring-primary/15">
          <Building2 className="size-5" />
        </span>
        <div className="min-w-0">
          <h1 className="truncate font-display text-2xl font-semibold tracking-tight sm:text-3xl">
            {clinic.name}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Cliente desde {formatDateTime(clinic.created_at)} · assistente “
            {clinic.assistant_name}”
          </p>
        </div>
      </div>
      <ClinicTabs
        overview={overview}
        whatsapp={
          <PanelCard>
            <WhatsappTechForm
              clinicId={clinic.id}
              tokenStored={Boolean(secrets.whatsapp_token)}
              appSecretStored={Boolean(secrets.whatsapp_app_secret)}
              initial={{
                phoneNumberId: clinic.whatsapp_phone_number_id ?? "",
                wabaId: clinic.whatsapp_waba_id ?? "",
                displayPhone: clinic.whatsapp_display_phone ?? "",
                token: "",
                removeToken: false,
                appSecret: "",
                removeAppSecret: false,
              }}
            />
          </PanelCard>
        }
        templates={
          <PanelCard>
            <LegacyNote>
              Reserva do tempo em que a equipe configurava os modelos à mão.
              Hoje a clínica cria os dela em Mensagens prontas, e eles têm
              prioridade. Use aqui só se um lembrete ou aviso precisar de um
              modelo aprovado fora do painel.
            </LegacyNote>
            <TemplatesForm
              clinicId={clinic.id}
              initial={{
                reminderTemplate: clinic.reminder_template_name ?? "",
                staffAlertTemplate: clinic.staff_alert_template_name ?? "",
                language: clinic.template_language,
              }}
            />
          </PanelCard>
        }
        agenda={
          <PanelCard>
            <LegacyNote>
              Para um sistema de agenda que não tem conexão pronta no painel,
              ligado por webhook ou API pela equipe. Google Agenda e Clínica
              Experts a própria clínica conecta no menu Agenda do painel.
            </LegacyNote>
            <AgendaForm
              clinicId={clinic.id}
              apiKeyStored={Boolean(secrets.agenda_api_key)}
              initial={{
                providerName: integration?.provider_name ?? "",
                // O Google Agenda é conectado pela própria clínica, no painel dela.
                mode: integration?.mode === "custom" ? "custom" : "webhook",
                webhookUrl: integration?.webhook_url ?? "",
                actionsConfig: integration?.actions_config
                  ? JSON.stringify(integration.actions_config, null, 2)
                  : "",
                enabled: integration?.enabled ?? false,
                apiKey: "",
                removeApiKey: false,
              }}
            />
          </PanelCard>
        }
        audit={
          <PanelCard>
            <AuditList
              entries={auditRes.data!.map((e) => ({
                id: e.id,
                action: e.action,
                details: e.details,
                createdAt: e.created_at,
                who: e.profiles?.full_name ?? null,
              }))}
            />
          </PanelCard>
        }
      />
    </>
  );
}

function Item({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}

/** Explica, no topo das abas antigas, quando ainda vale usar a configuração manual. */
function LegacyNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-5 rounded-xl bg-muted/60 p-3 text-sm text-muted-foreground">
      {children}
    </p>
  );
}
