"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";

import { saveNotificationSettings } from "@/app/(painel)/painel/avisos/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  CHANNEL_LABELS,
  MAX_STAFF_PHONES,
  STAFF_CHANNELS,
  type NotificationSettings,
  type StaffChannel,
} from "@/lib/notifications/channels";
import { REMINDER_OPTIONS } from "@/lib/painel/validation";
import { cn } from "@/lib/utils";

const CHANNEL_HINTS: Record<StaffChannel, string> = {
  whatsapp:
    "Enviado pelo número da clínica. Sem custo se o número da equipe escreveu para a clínica nas últimas 24 horas; fora disso, usa a mensagem pronta “Aviso para a equipe”.",
  email: "Enviado pela LumenzIA, sem custo para a clínica.",
};

const reminderLabel = (hours: number) =>
  hours === 0
    ? "Sem lembrete"
    : hours === 24
      ? "1 dia antes"
      : hours === 48
        ? "2 dias antes"
        : `${hours} horas antes`;

function Row({
  id,
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  hint: React.ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <Label htmlFor={id} className="text-sm font-medium">
          {label}
        </Label>
        <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>
      </div>
      <Switch
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
      />
    </div>
  );
}

/**
 * Tudo do lembrete do paciente (quando e por onde sai, e onde fica o texto) e por onde a
 * equipe é avisada (paciente pedindo atendimento, cota do plano acabou).
 */
export function NotificationSettingsForm({
  initial,
  emailReady,
  bookingAsksEmail,
}: {
  initial: NotificationSettings;
  /** O envio de e-mail da LumenzIA está configurado. */
  emailReady: boolean;
  /** O e-mail é pedido no agendamento (Roteiro de atendimento › Dados do agendamento). */
  bookingAsksEmail: boolean;
}) {
  const [values, setValues] = useState(initial);
  // Sempre ao menos um campo para digitar.
  const phones = values.phones.length ? values.phones : [""];
  const setPhones = (list: string[]) => setValues({ ...values, phones: list });
  const [pending, startTransition] = useTransition();
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  const remindersOn = values.reminderHoursBefore > 0;

  const toggle = (channel: StaffChannel, on: boolean) =>
    setValues({
      ...values,
      channels: STAFF_CHANNELS.filter((c) =>
        c === channel ? on : values.channels.includes(c),
      ),
    });

  const save = () =>
    startTransition(async () => {
      const result = await saveNotificationSettings(values);
      if (!result.ok) toast.error(result.error);
      else toast.success("Salvo.");
    });

  return (
    <form
      className="grid gap-8"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <section className="grid gap-4">
        <div>
          <h3 className="text-sm font-semibold">Lembretes para o paciente</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Enviados antes do horário marcado, quando a agenda da clínica está
            conectada. O texto é a mensagem pronta “Lembrete de agendamento”, em{" "}
            <Link href="/painel/mensagens" className="underline">
              Mensagens prontas
            </Link>
            .
          </p>
        </div>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Quando enviar</legend>
          <div role="radiogroup" className="flex flex-wrap gap-2">
            {REMINDER_OPTIONS.map((h) => {
              const on = values.reminderHoursBefore === h;
              return (
                <button
                  key={h}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() =>
                    setValues({ ...values, reminderHoursBefore: h })
                  }
                  className={cn(
                    "rounded-full border px-3.5 py-1.5 text-sm transition-colors",
                    on
                      ? "border-primary bg-primary/10 text-primary"
                      : "hover:bg-accent/50",
                  )}
                >
                  {reminderLabel(h)}
                </button>
              );
            })}
          </div>
        </fieldset>
        <div className="divide-y rounded-xl border px-4 py-3">
          <Row
            id="reminder-whatsapp"
            label="WhatsApp"
            hint={
              remindersOn
                ? "Sempre enviado, pela mensagem pronta de lembrete."
                : "Escolha acima quando enviar para ligar os lembretes."
            }
            checked={remindersOn}
            disabled
            onChange={() => {}}
          />
          <Row
            id="reminder-email"
            label="E-mail"
            hint={
              !emailReady ? (
                "Ainda não disponível: a LumenzIA está configurando o envio de e-mails."
              ) : !bookingAsksEmail ? (
                <>
                  Para usar, peça o e-mail em{" "}
                  <Link href="/painel/dados-agendamento" className="underline">
                    Dados do agendamento
                  </Link>
                  . Só recebe quem informou o e-mail.
                </>
              ) : (
                "Vai também para o e-mail informado no agendamento, com o nome da clínica como remetente."
              )
            }
            checked={values.reminderByEmail}
            disabled={
              !emailReady || (!bookingAsksEmail && !values.reminderByEmail)
            }
            onChange={(on) => setValues({ ...values, reminderByEmail: on })}
          />
        </div>
      </section>

      <section className="grid gap-4">
        <div>
          <h3 className="text-sm font-semibold">Avisos para a equipe</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Quando um paciente pede para falar com uma pessoa (ou a assistente
            não consegue ajudar) ou quando o limite de mensagens do plano acaba.
            O aviso também aparece no painel, em Conversas.
          </p>
          <p className="mt-2 text-sm">
            Cada pessoa também pode receber no próprio celular, como aviso de
            app.{" "}
            <Link
              href="/painel/conta#app-no-celular"
              className="font-medium text-primary hover:underline"
            >
              Ver como ativar no iPhone e no Android
            </Link>
          </p>
        </div>
        <div className="divide-y rounded-xl border px-4 py-3">
          {STAFF_CHANNELS.map((channel) => (
            <Row
              key={channel}
              id={`staff-${channel}`}
              label={CHANNEL_LABELS[channel]}
              hint={
                channel === "email" && !emailReady
                  ? "Ainda não disponível: a LumenzIA está configurando o envio de e-mails."
                  : CHANNEL_HINTS[channel]
              }
              checked={values.channels.includes(channel)}
              disabled={channel === "email" && !emailReady}
              onChange={(on) => toggle(channel, on)}
            />
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid content-start gap-1.5">
            <Label htmlFor="staff-phone-0">WhatsApp da equipe</Label>
            {phones.map((phone, i) => (
              <div key={i} className="flex gap-2">
                <Input
                  id={`staff-phone-${i}`}
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="(11) 99999-0000"
                  maxLength={40}
                  value={phone}
                  aria-label={`WhatsApp da equipe ${i + 1}`}
                  onChange={(e) =>
                    setPhones(
                      phones.map((p, j) => (j === i ? e.target.value : p)),
                    )
                  }
                />
                {phones.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remover o número ${i + 1}`}
                    onClick={() => setPhones(phones.filter((_, j) => j !== i))}
                  >
                    <X />
                  </Button>
                )}
              </div>
            ))}
            {phones.length < MAX_STAFF_PHONES && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="justify-self-start"
                onClick={() => setPhones([...phones, ""])}
              >
                <Plus />
                Adicionar número
              </Button>
            )}
            <p className="text-xs text-muted-foreground">
              Até {MAX_STAFF_PHONES} números, diferentes do que a assistente
              usa. Todos recebem os avisos, e a assistente não responde
              mensagens que chegam deles.
            </p>
            <p className="rounded-lg bg-primary/5 px-3 py-2 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">
                Dica para gastar menos:
              </span>{" "}
              peça para cada número da equipe mandar qualquer mensagem, como um
              “bom dia”, para o WhatsApp da clínica uma vez por dia. Assim os
              avisos saem como mensagem comum, sem custo, e não como mensagem
              pronta, que a Meta cobra.
            </p>
          </div>
          <div className="grid content-start gap-1.5">
            <Label htmlFor="staff-email">E-mail da equipe</Label>
            <Input
              id="staff-email"
              type="email"
              autoComplete="email"
              placeholder="recepcao@clinica.com.br"
              maxLength={254}
              value={values.email}
              onChange={(e) => setValues({ ...values, email: e.target.value })}
            />
          </div>
        </div>
      </section>

      <div className="flex justify-end">
        <Button type="submit" disabled={pending || !dirty}>
          {pending && <Loader2 className="animate-spin" />}
          Salvar
        </Button>
      </div>
    </form>
  );
}
