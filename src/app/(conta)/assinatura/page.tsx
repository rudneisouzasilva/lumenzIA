import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  CheckCircle2,
  Clock3,
  KeyRound,
  Settings2,
  Megaphone,
  TicketPercent,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/user";
import {
  getMpPublicKey,
  getPaymentMode,
  type PaymentMode,
} from "@/lib/billing/config";
import {
  findRecentPending,
  findScheduledResume,
  getClinicSubscriptions,
  isInGracePeriod,
  getMyClinic,
  pickActiveSubscription,
  type SubscriptionRow,
} from "@/lib/billing/subscription";
import { pendingCoupon } from "@/lib/billing/discount";
import { discountLabel } from "@/lib/billing/price";
import { getPlans } from "@/lib/data/plans";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatDate, formatPrice } from "@/lib/format";
import { whatsappLink } from "@/lib/site";

import { CancelRenewalButton } from "./cancel-renewal-button";
import { ChangePlan } from "./change-plan";
import { CouponBox } from "./coupon-box";
import { PlanPicker } from "./plan-picker";

export const metadata: Metadata = { title: "Assinatura" };

export default function SubscriptionPage({
  searchParams,
}: PageProps<"/assinatura">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SubscriptionView searchParams={searchParams} />
    </Suspense>
  );
}

async function SubscriptionView({
  searchParams,
}: Pick<PageProps<"/assinatura">, "searchParams">) {
  const params = await searchParams;
  const planParam = typeof params.plano === "string" ? params.plano : null;
  const couponParam =
    typeof params.cupom === "string"
      ? params.cupom.toUpperCase().slice(0, 30)
      : null;
  const back = new URLSearchParams();
  if (planParam) back.set("plano", planParam);
  if (couponParam) back.set("cupom", couponParam);
  const { supabase, user } = await requireUser(
    back.size ? `/assinatura?${back}` : "/assinatura",
  );

  const [clinic, plans] = await Promise.all([
    getMyClinic(supabase, user.id),
    getPlans(),
  ]);
  const firstName =
    String(user.user_metadata?.full_name ?? "").split(" ")[0] || "olá";

  let mode: PaymentMode | null = null;
  try {
    mode = getPaymentMode();
  } catch (e) {
    console.error("[assinatura]", (e as Error).message);
  }

  if (!clinic) {
    // Conta só da equipe LumenzIA: não assina plano nenhum.
    const { data: isAdmin } = await supabase.rpc("is_lumenzia_team");
    if (isAdmin) redirect("/admin");
    return (
      <Notice
        icon={<TriangleAlert className="size-6 text-destructive" />}
        title="Sua conta não está ligada a uma clínica"
      >
        Isso não deveria acontecer.{" "}
        <a
          href={whatsappLink("Olá! Minha conta da LumenzIA está sem clínica.")}
          className="font-medium text-primary underline underline-offset-4"
        >
          Fale com a gente no WhatsApp
        </a>{" "}
        que resolvemos.
      </Notice>
    );
  }

  const subs = await getClinicSubscriptions(supabase, clinic.id);
  const active = pickActiveSubscription(subs);
  const pending = active ? undefined : findRecentPending(subs);
  const resume =
    active?.status === "cancelled"
      ? findScheduledResume(subs, active.id)
      : null;
  const resumePlan = resume
    ? plans.find((p) => p.code === resume.plans?.code)
    : undefined;
  // Acesso liberado (por exemplo, cupom de 100%) com o cartão já cadastrado: a primeira
  // cobrança sai sozinha quando o acesso liberado termina.
  const scheduledCharge = active?.is_grant
    ? findScheduledResume(subs, active.id)
    : null;
  const scheduledPlan = scheduledCharge
    ? plans.find((p) => p.code === scheduledCharge.plans?.code)
    : undefined;
  const isOwner = clinic.role === "owner";

  // Cupons: o de desconto já aplicado (esperando a assinatura) e o sugerido pelo link do cadastro.
  const admin = createAdminClient();
  const [coupon, redeemed] = isOwner
    ? await Promise.all([
        pendingCoupon(admin, clinic.id),
        admin
          .from("coupon_redemptions")
          .select("id", { count: "exact", head: true })
          .eq("clinic_id", clinic.id),
      ])
    : [null, null];
  const signupCoupon =
    typeof user.user_metadata?.coupon_code === "string"
      ? user.user_metadata.coupon_code
      : null;
  const suggestedCoupon =
    couponParam ?? (redeemed?.count ? null : signupCoupon);
  const paidActive = Boolean(
    active && !active.is_grant && active.status !== "cancelled",
  );
  const showCouponBox = Boolean(isOwner && mode && !paidActive && !coupon);
  const discount = coupon
    ? {
        percent: coupon.percent,
        months: coupon.months,
        planCodes: coupon.planCodes,
      }
    : null;
  const canChangePlan =
    mode &&
    isOwner &&
    active &&
    !active.is_grant &&
    active.status !== "cancelled" &&
    !isInGracePeriod(active);
  const nextPlanCode =
    canChangePlan && active.next_plan_id
      ? ((
          await supabase
            .from("plans")
            .select("code")
            .eq("id", active.next_plan_id)
            .maybeSingle()
        ).data?.code ?? null)
      : null;

  // Reajustes agendados: quem assina agora também fica sabendo antes da data.
  const { data: scheduled } = await supabase
    .from("price_changes")
    .select("plan_id, old_price_cents, new_price_cents, effective_at")
    .eq("status", "agendado")
    .order("effective_at");
  const { data: planNames } = scheduled?.length
    ? await supabase
        .from("plans")
        .select("id, name")
        .in(
          "id",
          scheduled.map((c) => c.plan_id),
        )
    : { data: [] };
  const priceChanges = (scheduled ?? []).map((c) => ({
    ...c,
    name: planNames?.find((p) => p.id === c.plan_id)?.name ?? "Plano",
  }));

  return (
    <div className="space-y-10">
      <div>
        <p className="text-sm font-medium text-primary">{clinic.name}</p>
        <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight sm:text-4xl">
          {active ? `Tudo certo, ${firstName}!` : `Falta pouco, ${firstName}`}
        </h1>
        <p className="mt-2 text-muted-foreground">
          {active
            ? "Sua assinatura está ativa. Aqui você acompanha o plano e o uso do mês."
            : "Escolha o plano da sua clínica para liberar a assistente."}
        </p>
      </div>

      {params["cupom-gratis"] === "ativado" && active?.is_grant && (
        <Notice
          icon={<TicketPercent className="size-5 text-primary" />}
          title="Cupom ativado"
        >
          {scheduledCharge
            ? `Seu plano está liberado sem cobrança até ${formatDate(active.current_period_end!)}. O cartão ficou cadastrado e a primeira cobrança só sai nessa data.`
            : "Seu plano está liberado sem cobrança."}
        </Notice>
      )}
      {params.senha === "alterada" && (
        <Notice
          icon={<KeyRound className="size-5 text-primary" />}
          title="Senha alterada"
        >
          Da próxima vez, entre com a nova senha.
        </Notice>
      )}

      {coupon && (
        <Notice
          icon={<TicketPercent className="size-5 text-primary" />}
          title={`Cupom ${coupon.code} aplicado`}
        >
          Desconto de {discountLabel(coupon.percent, coupon.months)}
          {coupon.planCodes
            ? ` nos planos ${plans
                .filter((p) => coupon.planCodes!.includes(p.code))
                .map((p) => p.name)
                .join(", ")}`
            : ""}
          . O valor com desconto já aparece nos planos abaixo. O cupom vale por
          1 hora: se sair sem assinar, é só digitá-lo de novo.
        </Notice>
      )}
      {priceChanges.length > 0 && (
        <Notice
          icon={<Megaphone className="size-5 text-primary" />}
          title="Novos preços agendados"
        >
          {priceChanges
            .map(
              (c) =>
                `${c.name}: de ${formatPrice(c.old_price_cents)} para ${formatPrice(c.new_price_cents)} por mês a partir de ${formatDate(c.effective_at)}`,
            )
            .join("; ")}
          . O período já pago não muda: o novo valor sai na primeira cobrança a
          partir dessa data.
        </Notice>
      )}
      {showCouponBox && <CouponBox initialCode={suggestedCoupon} />}
      {active?.discount_percent && !active.is_grant ? (
        <Notice
          icon={<TicketPercent className="size-5 text-primary" />}
          title="Você tem um desconto"
        >
          {discountLabel(active.discount_percent, active.discount_months)}
          {active.discount_months
            ? ", contando a partir da cobrança seguinte ao desconto. Depois, a assinatura volta ao valor normal do plano."
            : "."}
        </Notice>
      ) : null}
      {active && (
        <ActiveSubscription
          sub={active}
          canCancel={
            isOwner &&
            (active.is_grant
              ? Boolean(scheduledCharge)
              : active.status !== "cancelled")
          }
          resumed={Boolean(resume)}
        />
      )}
      {active && scheduledCharge && (
        <Notice
          icon={<CheckCircle2 className="size-5 text-emerald-600" />}
          title="Cartão cadastrado"
        >
          Quando o acesso liberado terminar, em{" "}
          {formatDate(active.current_period_end!)}, a assinatura do{" "}
          {scheduledCharge.plans?.name ?? "plano"} começa sozinha
          {scheduledPlan
            ? `, com a primeira cobrança de ${formatPrice(scheduledPlan.priceCents)}`
            : ""}
          . Nada é cobrado antes disso.
        </Notice>
      )}
      {canChangePlan && active.plans && (
        <ChangePlan
          plans={plans}
          currentCode={active.plans.code}
          nextCode={nextPlanCode}
          renewal={formatDate(active.current_period_end!)}
          remainingDays={remainingDays(active.current_period_end)}
          testMode={mode === "mock"}
          cardPublicKey={mode === "mercadopago" ? getMpPublicKey() : null}
          payerEmail={user.email ?? ""}
        />
      )}
      {active?.is_grant && !scheduledCharge && mode && isOwner && (
        <div id="trocar-plano" className="scroll-mt-24 space-y-4">
          <div>
            <h2 className="font-display text-xl font-semibold">
              Quer continuar depois do período liberado?
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Você pode assinar agora: os dias que faltam continuam valendo e o
              primeiro mês pago começa quando eles terminam.
            </p>
          </div>
          <PlanPicker
            plans={plans}
            initialCode={planParam}
            testMode={mode === "mock"}
            cardPublicKey={mode === "mercadopago" ? getMpPublicKey() : null}
            payerEmail={user.email ?? ""}
            discount={discount}
            disabledReason={
              isOwner ? null : "Só a dona da conta pode assinar um plano."
            }
          />
        </div>
      )}
      {active && resume && (
        <Notice
          icon={<CheckCircle2 className="size-5 text-emerald-600" />}
          title="Renovação reativada"
        >
          A assinatura volta a renovar no {resume.plans?.name ?? "plano"} quando
          o período atual terminar, em {formatDate(active.current_period_end!)}.
          A próxima cobrança
          {resumePlan ? `, de ${formatPrice(resumePlan.priceCents)},` : ""} só
          sai nessa data.
        </Notice>
      )}
      {active &&
        !resume &&
        !active.is_grant &&
        active.status === "cancelled" &&
        mode &&
        isOwner && (
          <div id="trocar-plano" className="scroll-mt-24 space-y-4">
            <div>
              <h2 className="font-display text-xl font-semibold">
                Quer voltar a assinar?
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Escolha um plano: nada é cobrado agora. A assinatura volta a
                renovar sozinha e a primeira cobrança sai só quando o período já
                pago terminar.
              </p>
            </div>
            <PlanPicker
              plans={plans}
              initialCode={planParam}
              testMode={mode === "mock"}
              cardPublicKey={mode === "mercadopago" ? getMpPublicKey() : null}
              payerEmail={user.email ?? ""}
              discount={discount}
              disabledReason={null}
            />
          </div>
        )}
      {active ? null : (
        <>
          {pending && (
            <Notice
              icon={<Clock3 className="size-5 text-glow" />}
              title={`Pagamento do ${pending.plans?.name ?? "plano"} ainda não confirmado`}
            >
              Se você já autorizou a cobrança,{" "}
              <Link
                href={`/pagamento?assinatura=${pending.id}`}
                className="font-medium text-primary underline underline-offset-4"
              >
                acompanhe aqui
              </Link>
              . Ou escolha um plano abaixo para começar de novo.
            </Notice>
          )}
          {!mode ? (
            <Notice
              icon={<TriangleAlert className="size-5 text-destructive" />}
              title="Cobrança indisponível"
            >
              A cobrança não está configurada neste ambiente. Fale com o
              suporte.
            </Notice>
          ) : (
            <PlanPicker
              plans={plans}
              initialCode={planParam}
              testMode={mode === "mock"}
              cardPublicKey={mode === "mercadopago" ? getMpPublicKey() : null}
              payerEmail={user.email ?? ""}
              discount={discount}
              disabledReason={
                isOwner ? null : "Só a dona da conta pode assinar um plano."
              }
            />
          )}
        </>
      )}
    </div>
  );
}

/** Dias que faltam no período pago (fora do componente: o horário de agora não é renderização). */
function remainingDays(periodEnd: string | null) {
  if (!periodEnd) return 0;
  return Math.max(0, (Date.parse(periodEnd) - Date.now()) / 86_400_000);
}

function ActiveSubscription({
  sub,
  canCancel,
  resumed,
}: {
  sub: SubscriptionRow;
  canCancel: boolean;
  /** Renovação reativada depois de cancelada: a cobrança volta no fim do período. */
  resumed: boolean;
}) {
  const quota = sub.plans?.message_quota ?? 0;
  const used = sub.messages_used_this_period;
  const percent = quota ? Math.min(100, Math.round((used / quota) * 100)) : 0;
  const inGrace = isInGracePeriod(sub);
  const cancelled = sub.status === "cancelled" && !resumed;
  const granted = sub.is_grant;
  const until = inGrace ? sub.grace_until! : sub.current_period_end!;

  return (
    <section className="overflow-hidden rounded-2xl border bg-card shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b bg-gradient-to-r from-primary/10 via-transparent to-glow/10 p-6">
        <div>
          <p className="text-sm text-muted-foreground">Seu plano</p>
          <p className="font-display text-2xl font-semibold">
            {sub.plans?.name ?? "Plano"}
          </p>
        </div>
        <span
          className={
            inGrace
              ? "inline-flex items-center gap-1.5 rounded-full bg-destructive/10 px-3 py-1 text-sm font-medium text-destructive"
              : cancelled
                ? "inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-sm font-medium text-muted-foreground"
                : "inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-sm font-medium text-emerald-600 dark:text-emerald-400"
          }
        >
          {inGrace ? (
            <TriangleAlert className="size-4" />
          ) : (
            <CheckCircle2 className="size-4" />
          )}
          {inGrace
            ? "Pagamento recusado"
            : granted
              ? "Acesso liberado"
              : cancelled
                ? "Renovação cancelada"
                : "Ativa"}
        </span>
      </div>

      <div className="grid gap-8 p-6 sm:grid-cols-2">
        <div>
          <p className="text-sm text-muted-foreground">
            Mensagens da IA neste ciclo
          </p>
          <p className="mt-1 font-display text-2xl font-semibold">
            {used.toLocaleString("pt-BR")}{" "}
            <span className="text-base font-normal text-muted-foreground">
              de {quota.toLocaleString("pt-BR")}
            </span>
          </p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-gradient-to-r from-primary to-glow transition-[width] duration-700"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
        <div>
          <p className="text-sm text-muted-foreground">
            {inGrace
              ? "Atendimento garantido até"
              : cancelled || granted
                ? "Acesso até"
                : "Próxima renovação"}
          </p>
          <p className="mt-1 font-display text-2xl font-semibold">
            {formatDate(until)}
          </p>
          {granted && (
            <p className="mt-2 text-sm text-muted-foreground">
              {sub.grant_note?.startsWith("Cupom ")
                ? `Liberado pelo ${sub.grant_note.replace("Cupom ", "cupom ")}, sem cobrança até essa data.`
                : "Liberado pela equipe LumenzIA, sem cobrança. Termina sozinho nessa data."}
            </p>
          )}
          {inGrace && (
            <p className="mt-2 text-sm text-muted-foreground">
              O Mercado Pago vai tentar cobrar de novo. Confira o cartão
              cadastrado para não interromper o atendimento.
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t p-6">
        <Button asChild>
          <Link href="/painel">
            <Settings2 />
            Configurar a assistente
          </Link>
        </Button>
        {canCancel && <CancelRenewalButton until={formatDate(until)} />}
      </div>
    </section>
  );
}

function Notice({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-4 rounded-2xl border bg-card p-5 shadow-sm">
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div>
        <p className="font-medium">{title}</p>
        <p className="mt-1 text-sm text-muted-foreground">{children}</p>
      </div>
    </div>
  );
}

function PageSkeleton() {
  return (
    <div className="animate-pulse space-y-10" aria-hidden>
      <div className="space-y-3">
        <div className="h-4 w-32 rounded bg-muted" />
        <div className="h-9 w-72 rounded bg-muted" />
        <div className="h-4 w-96 max-w-full rounded bg-muted" />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-56 rounded-2xl bg-muted" />
        ))}
      </div>
    </div>
  );
}
