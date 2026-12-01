"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Controller, useForm, useWatch } from "react-hook-form";
import { Loader2, MailCheck, Sparkles } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { Field, FormAlert, PasswordStrength } from "@/components/auth/field";
import { PhoneField } from "@/components/auth/phone-field";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/lib/format";
import { signUpSchema, type SignUpInput } from "@/lib/auth/validation";
import { zodResolver } from "@/lib/auth/zod-resolver";

import { signUp } from "../actions";

type PlanOption = { code: string; name: string; priceCents: number };

export function SignUpForm({ plans }: { plans: PlanOption[] }) {
  const search = useSearchParams();
  const planCode = search.get("plano") ?? undefined;
  const couponCode = search.get("cupom")?.toUpperCase() ?? undefined;
  const plan = plans.find((p) => p.code === planCode);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<SignUpInput>({
    resolver: zodResolver(signUpSchema),
    mode: "onTouched",
    defaultValues: {
      fullName: "",
      clinicName: "",
      phone: "",
      // Vindo do login ("Não encontramos cadastro"): o e-mail já aparece preenchido.
      email: search.get("email")?.trim().slice(0, 254) ?? "",
      password: "",
    },
  });

  const password = useWatch({ control, name: "password" });

  const onSubmit = handleSubmit((values) => {
    setError(null);
    startTransition(async () => {
      const result = await signUp(values, plan?.code, couponCode);
      if (!result) return;
      if (result.ok) setSentTo(values.email);
      else setError(result.error);
    });
  });

  return (
    <AnimatePresence mode="wait" initial={false}>
      {sentTo ? (
        <motion.div
          key="sent"
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          className="rounded-2xl border bg-card p-8 text-center shadow-sm"
        >
          <motion.span
            initial={{ scale: 0, rotate: -20 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 16 }}
            className="mx-auto flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary"
          >
            <MailCheck className="size-7" />
          </motion.span>
          <h2 className="mt-5 font-display text-xl font-semibold">
            Confira seu e-mail
          </h2>
          <p className="mt-2 text-muted-foreground">
            Enviamos um link de confirmação para{" "}
            <strong className="text-foreground">{sentTo}</strong>. Clique nele
            para ativar a conta e escolher o plano.
          </p>
          <p className="mt-4 text-sm text-muted-foreground">
            Não chegou? Veja a caixa de spam ou{" "}
            <button
              type="button"
              onClick={() => setSentTo(null)}
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              corrija o e-mail
            </button>
            .
          </p>
        </motion.div>
      ) : (
        <motion.form
          key="form"
          exit={{ opacity: 0, scale: 0.98 }}
          onSubmit={onSubmit}
          noValidate
          className="grid gap-5"
        >
          {plan && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm">
              <span className="flex items-center gap-2">
                <Sparkles className="size-4 text-primary" />
                Plano escolhido: <strong>{plan.name}</strong>
              </span>
              <span className="text-muted-foreground">
                {formatPrice(plan.priceCents)}/mês
              </span>
            </div>
          )}
          {couponCode && (
            <div className="flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm">
              <Sparkles className="size-4 text-primary" />
              Cupom <strong>{couponCode}</strong>: você usa logo depois de criar
              a conta.
            </div>
          )}
          <FormAlert message={error} />
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              label="Seu nome"
              autoComplete="name"
              error={errors.fullName?.message}
              {...register("fullName")}
            />
            <Field
              label="Nome da clínica"
              autoComplete="organization"
              error={errors.clinicName?.message}
              {...register("clinicName")}
            />
          </div>
          <Controller
            control={control}
            name="phone"
            render={({ field }) => (
              <PhoneField
                label="WhatsApp"
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                error={errors.phone?.message}
              />
            )}
          />
          <Field
            label="E-mail"
            type="email"
            autoComplete="email"
            placeholder="voce@suaclinica.com.br"
            error={errors.email?.message}
            {...register("email")}
          />
          <Field
            label="Senha"
            type="password"
            autoComplete="new-password"
            error={errors.password?.message}
            hint={<PasswordStrength value={password} />}
            {...register("password")}
          />
          <Button type="submit" size="lg" disabled={pending} className="mt-1">
            {pending && <Loader2 className="animate-spin" />}
            Criar conta
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            Ao criar a conta você concorda com os{" "}
            <Link href="/termos" className="underline underline-offset-4">
              termos de uso
            </Link>{" "}
            e a{" "}
            <Link href="/privacidade" className="underline underline-offset-4">
              política de privacidade
            </Link>
            .
          </p>
        </motion.form>
      )}
    </AnimatePresence>
  );
}
