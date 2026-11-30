"use client";

import { useOptimistic, useState, useTransition } from "react";
import { useForm, useWatch } from "react-hook-form";
import {
  CalendarCog,
  FileText,
  LayoutDashboard,
  Loader2,
  ScrollText,
  Smartphone,
  Trash2,
  Unplug,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import {
  activateClinicWhatsapp,
  adminDisconnectWhatsapp,
  deleteClinic,
  saveClinicAgenda,
  saveClinicTemplates,
  saveClinicWhatsapp,
  setClinicAssistant,
  setClinicMediaLimits,
  setClinicTestLimit,
} from "@/app/(admin)/admin/actions";
import { Field } from "@/components/auth/field";
import {
  SaveButton,
  TextareaField,
  useSave,
} from "@/components/painel/form-parts";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { zodResolver } from "@/lib/auth/zod-resolver";
import {
  agendaSchema,
  templatesSchema,
  whatsappTechSchema,
  type Agenda,
  type Templates,
  type WhatsappTech,
} from "@/lib/admin/validation";
import { cn } from "@/lib/utils";

/** Abas da ficha da clínica. Visão geral e auditoria chegam prontas do servidor. */
export function ClinicTabs({
  overview,
  whatsapp,
  templates,
  agenda,
  audit,
}: Record<
  "overview" | "whatsapp" | "templates" | "agenda" | "audit",
  React.ReactNode
>) {
  return (
    <Tabs defaultValue="geral">
      <TabsList>
        <TabsTrigger value="geral">
          <LayoutDashboard />
          Visão geral
        </TabsTrigger>
        <TabsTrigger value="whatsapp">
          <Smartphone />
          WhatsApp
        </TabsTrigger>
        <TabsTrigger value="templates">
          <FileText />
          Modelos antigos
        </TabsTrigger>
        <TabsTrigger value="agenda">
          <CalendarCog />
          Agenda sob medida
        </TabsTrigger>
        <TabsTrigger value="auditoria">
          <ScrollText />
          Auditoria
        </TabsTrigger>
      </TabsList>
      <TabsContent value="geral">{overview}</TabsContent>
      <TabsContent value="whatsapp">{whatsapp}</TabsContent>
      <TabsContent value="templates">{templates}</TabsContent>
      <TabsContent value="agenda">{agenda}</TabsContent>
      <TabsContent value="auditoria">{audit}</TabsContent>
    </Tabs>
  );
}

function SecretHint({ stored }: { stored: boolean }) {
  return stored ? (
    <span className="text-emerald-600 dark:text-emerald-400">
      Guardado no Vault. Deixe em branco para manter.
    </span>
  ) : (
    <span>Nada guardado ainda.</span>
  );
}

function SwitchRow({
  id,
  label,
  hint,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border p-4">
      <div>
        <Label htmlFor={id}>{label}</Label>
        {hint && <p className="mt-1 text-sm text-muted-foreground">{hint}</p>}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

export function WhatsappTechForm({
  clinicId,
  initial,
  tokenStored,
  appSecretStored,
}: {
  clinicId: string;
  initial: WhatsappTech;
  tokenStored: boolean;
  appSecretStored: boolean;
}) {
  const form = useForm<WhatsappTech>({
    resolver: zodResolver(whatsappTechSchema),
    defaultValues: initial,
  });
  const { pending, saved, save } = useSave((v: WhatsappTech) =>
    saveClinicWhatsapp(clinicId, v),
  );
  const removeToken = useWatch({ control: form.control, name: "removeToken" });
  const removeAppSecret = useWatch({
    control: form.control,
    name: "removeAppSecret",
  });
  const errors = form.formState.errors;

  return (
    <form
      noValidate
      onSubmit={form.handleSubmit((values) =>
        save(values, () =>
          form.reset({
            ...values,
            token: "",
            removeToken: false,
            appSecret: "",
            removeAppSecret: false,
          }),
        ),
      )}
      className="grid gap-5"
    >
      <p className="rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground">
        O normal é a própria clínica conectar pelo botão “Conectar WhatsApp”.
        Use estes campos para corrigir uma conexão ou ligar um número que usa o
        app da própria clínica na Meta: salve, depois clique em “Conferir e
        ativar na Meta”. Trocar o Phone Number ID pausa a assistente.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Phone Number ID"
          inputMode="numeric"
          error={errors.phoneNumberId?.message}
          {...form.register("phoneNumberId")}
        />
        <Field
          label="WABA ID (conta do WhatsApp Business)"
          inputMode="numeric"
          error={errors.wabaId?.message}
          {...form.register("wabaId")}
        />
        <Field
          label="Número exibido"
          placeholder="+55 11 99999-0000"
          error={errors.displayPhone?.message}
          {...form.register("displayPhone")}
        />
      </div>
      <Field
        label="Token de acesso"
        type="password"
        autoComplete="off"
        disabled={removeToken}
        placeholder={tokenStored ? "••••••••" : "EAAG…"}
        hint={<SecretHint stored={tokenStored} />}
        error={errors.token?.message}
        {...form.register("token")}
      />
      {tokenStored && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" {...form.register("removeToken")} />
          Apagar o token guardado
        </label>
      )}
      <Field
        label="Chave Secreta do app da clínica (opcional)"
        type="password"
        autoComplete="off"
        disabled={removeAppSecret}
        placeholder={appSecretStored ? "••••••••" : ""}
        hint={
          <>
            Só quando o número usa o app da própria clínica na Meta
            (Configurações do app → Básico → Chave Secreta do Aplicativo). Ela
            confere os avisos que esse app manda para o nosso webhook.{" "}
            <SecretHint stored={appSecretStored} />
          </>
        }
        error={errors.appSecret?.message}
        {...form.register("appSecret")}
      />
      {appSecretStored && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" {...form.register("removeAppSecret")} />
          Apagar a chave guardada
        </label>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <SaveButton
          pending={pending}
          saved={saved}
          dirty={form.formState.isDirty}
        />
        <ActivateButton
          clinicId={clinicId}
          disabled={!tokenStored || form.formState.isDirty}
        />
      </div>
    </form>
  );
}

/** Confere o número na Meta, inscreve o app nos avisos da conta e cuida dos templates. */
function ActivateButton({
  clinicId,
  disabled,
}: {
  clinicId: string;
  disabled: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [notes, setNotes] = useState<string[]>([]);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={disabled || pending}
        onClick={() =>
          startTransition(async () => {
            const result = await activateClinicWhatsapp(clinicId);
            if (!result.ok) {
              setNotes([]);
              toast.error(result.error);
              return;
            }
            setNotes(result.notes);
            toast.success(
              "Número conferido e app inscrito na conta. Templates sincronizados.",
            );
          })
        }
      >
        {pending && <Loader2 className="animate-spin" />}
        Conferir e ativar na Meta
      </Button>
      {notes.length > 0 && (
        <ul className="w-full list-disc space-y-1 pl-5 text-sm text-amber-700 dark:text-amber-400">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
    </>
  );
}

export function TemplatesForm({
  clinicId,
  initial,
}: {
  clinicId: string;
  initial: Templates;
}) {
  const form = useForm<Templates>({
    resolver: zodResolver(templatesSchema),
    defaultValues: initial,
  });
  const { pending, saved, save } = useSave((v: Templates) =>
    saveClinicTemplates(clinicId, v),
  );
  const errors = form.formState.errors;

  return (
    <form
      noValidate
      onSubmit={form.handleSubmit((values) =>
        save(values, () => form.reset(values)),
      )}
      className="grid gap-5"
    >
      <p className="rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground">
        Templates aprovados na conta do WhatsApp Business da clínica, usados
        fora da janela de 24 horas. O nome e a quantidade de variáveis precisam
        bater com o aprovado na Meta.
      </p>
      <Field
        label="Lembrete de agendamento"
        placeholder="lembrete_agendamento"
        hint="Variáveis: {{1}} primeiro nome do paciente, {{2}} data e hora."
        error={errors.reminderTemplate?.message}
        {...form.register("reminderTemplate")}
      />
      <Field
        label="Aviso à equipe"
        placeholder="aviso_atendimento"
        hint="Variáveis: {{1}} contato (ou assunto do aviso), {{2}} mensagem do paciente."
        error={errors.staffAlertTemplate?.message}
        {...form.register("staffAlertTemplate")}
      />
      <Field
        label="Idioma dos templates"
        className="sm:max-w-48"
        error={errors.language?.message}
        {...form.register("language")}
      />
      <SaveButton
        pending={pending}
        saved={saved}
        dirty={form.formState.isDirty}
      />
    </form>
  );
}

export function AgendaForm({
  clinicId,
  initial,
  apiKeyStored,
}: {
  clinicId: string;
  initial: Agenda;
  apiKeyStored: boolean;
}) {
  const form = useForm<Agenda>({
    resolver: zodResolver(agendaSchema),
    defaultValues: initial,
  });
  const { pending, saved, save } = useSave((v: Agenda) =>
    saveClinicAgenda(clinicId, v),
  );
  const [mode, enabled, actionsConfig, removeApiKey] = useWatch({
    control: form.control,
    name: ["mode", "enabled", "actionsConfig", "removeApiKey"],
  });
  const errors = form.formState.errors;

  return (
    <form
      noValidate
      onSubmit={form.handleSubmit((values) =>
        save(values, () =>
          form.reset({ ...values, apiKey: "", removeApiKey: false }),
        ),
      )}
      className="grid gap-5"
    >
      <SwitchRow
        id="agenda-enabled"
        label="Agenda conectada"
        hint="Ligada, a assistente consulta e marca horários, e os lembretes passam a sair."
        checked={enabled}
        onChange={(v) => form.setValue("enabled", v, { shouldDirty: true })}
      />
      <Field
        label="Sistema da clínica"
        placeholder="Google Agenda, Clínica Experts…"
        error={errors.providerName?.message}
        {...form.register("providerName")}
      />
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Modo</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(
            [
              {
                value: "webhook",
                title: "Webhook",
                text: "Um POST com { action, ... } para o Zapier, Make ou n8n.",
              },
              {
                value: "custom",
                title: "API própria",
                text: "Método, URL, cabeçalhos e corpo por ação, com {{variáveis}}.",
              },
            ] as const
          ).map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={mode === option.value}
              onClick={() =>
                form.setValue("mode", option.value, { shouldDirty: true })
              }
              className={cn(
                "rounded-xl border p-4 text-left transition-colors",
                mode === option.value
                  ? "border-primary bg-primary/5"
                  : "hover:bg-accent/50",
              )}
            >
              <p className="text-sm font-medium">{option.title}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {option.text}
              </p>
            </button>
          ))}
        </div>
      </fieldset>
      {mode === "webhook" ? (
        <Field
          label="Endereço do webhook"
          placeholder="https://hook.us1.make.com/…"
          error={errors.webhookUrl?.message}
          {...form.register("webhookUrl")}
        />
      ) : (
        <TextareaField
          label="Ações (JSON)"
          hint={
            <>
              Uma chave por ação (consultar_disponibilidade, criar_agendamento,
              consultar_agendamentos, cancelar_agendamento, listar_agendamentos)
              com method, url, headers e body. Use <code>{"{{apiKey}}"}</code> e{" "}
              <code>{"{{calendarId}}"}</code>. Em criar_agendamento, os dados
              pedidos pela clínica chegam em <code>{"{{email}}"}</code>,{" "}
              <code>{"{{cpf}}"}</code>, <code>{"{{data_nascimento}}"}</code> e{" "}
              <code>{"{{dados_paciente}}"}</code> (tudo em texto).
            </>
          }
          className="[&_textarea]:min-h-64 [&_textarea]:font-mono [&_textarea]:text-xs"
          maxLength={20000}
          value={actionsConfig}
          error={errors.actionsConfig?.message}
          spellCheck={false}
          {...form.register("actionsConfig")}
        />
      )}
      <Field
        label="Chave da API"
        type="password"
        autoComplete="off"
        disabled={removeApiKey}
        placeholder={
          apiKeyStored
            ? "••••••••"
            : "Token, ou o JSON da conta de serviço do Google"
        }
        hint={<SecretHint stored={apiKeyStored} />}
        error={errors.apiKey?.message}
        {...form.register("apiKey")}
      />
      {apiKeyStored && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" {...form.register("removeApiKey")} />
          Apagar a chave guardada
        </label>
      )}
      <SaveButton
        pending={pending}
        saved={saved}
        dirty={form.formState.isDirty}
      />
    </form>
  );
}

/** Liga/pausa a assistente pela equipe (registrado na auditoria). */
export function AdminAssistantToggle({
  clinicId,
  active,
  connected,
}: {
  clinicId: string;
  active: boolean;
  connected: boolean;
}) {
  const [optimistic, setOptimistic] = useOptimistic(active);
  const [pending, startTransition] = useTransition();
  return (
    <Switch
      checked={optimistic}
      disabled={!connected || pending}
      aria-label="Assistente respondendo no WhatsApp"
      onCheckedChange={(value) =>
        startTransition(async () => {
          setOptimistic(value);
          const result = await setClinicAssistant(clinicId, value);
          if (!result.ok) toast.error(result.error);
          else
            toast.success(value ? "Assistente ligada." : "Assistente pausada.");
        })
      }
    />
  );
}

/** Limite mensal do Testar assistente da clínica, com o uso do mês ao lado. */
export function AdminTestLimit({
  clinicId,
  limit,
  used,
}: {
  clinicId: string;
  limit: number;
  used: number;
}) {
  const [value, setValue] = useState(String(limit));
  const [pending, startTransition] = useTransition();
  const changed = value.trim() !== String(limit);
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const result = await setClinicTestLimit(clinicId, value.trim());
          if (!result.ok) toast.error(result.error);
          else toast.success("Limite de testes salvo.");
        });
      }}
    >
      <label htmlFor="test-limit" className="text-muted-foreground">
        Mensagens de teste por mês
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          id="test-limit"
          type="number"
          inputMode="numeric"
          min={0}
          max={100000}
          step={1}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="w-28"
        />
        <Button type="submit" size="sm" disabled={pending || !changed}>
          {pending && <Loader2 className="animate-spin" />}
          Salvar
        </Button>
        <span className="text-muted-foreground">{used} usadas neste mês</span>
      </div>
      <p className="text-xs text-muted-foreground">
        Vale para o Testar assistente do painel. O padrão é 200, 0 pausa o
        Testar e o contador zera no dia 1º.
      </p>
    </form>
  );
}

/** Quantas fotos, vídeos e links a clínica pode cadastrar, com o que já está cadastrado. */
export function AdminMediaLimits({
  clinicId,
  limits,
  used,
}: {
  clinicId: string;
  limits: { photo_limit: number; video_limit: number; link_limit: number };
  used: { photo: number; video: number; link: number };
}) {
  const initial = {
    photo_limit: String(limits.photo_limit),
    video_limit: String(limits.video_limit),
    link_limit: String(limits.link_limit),
  };
  const [values, setValues] = useState(initial);
  const [pending, startTransition] = useTransition();
  const changed = (Object.keys(initial) as (keyof typeof initial)[]).some(
    (k) => values[k].trim() !== initial[k],
  );
  const fields = [
    { key: "photo_limit", label: "Fotos", used: used.photo, max: 500 },
    { key: "video_limit", label: "Vídeos", used: used.video, max: 100 },
    { key: "link_limit", label: "Links", used: used.link, max: 200 },
  ] as const;
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const result = await setClinicMediaLimits(clinicId, values);
          if (!result.ok) toast.error(result.error);
          else toast.success("Limites salvos.");
        });
      }}
    >
      <p className="text-muted-foreground">
        O que a clínica pode cadastrar para a assistente enviar
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        {fields.map((f) => (
          <div key={f.key} className="grid gap-1">
            <label htmlFor={`media-${f.key}`} className="text-xs font-medium">
              {f.label}
            </label>
            <Input
              id={`media-${f.key}`}
              type="number"
              inputMode="numeric"
              min={0}
              max={f.max}
              step={1}
              value={values[f.key]}
              onChange={(e) =>
                setValues((v) => ({ ...v, [f.key]: e.target.value }))
              }
              className="w-24"
            />
            <span className="text-xs text-muted-foreground">
              {f.used} cadastrados
            </span>
          </div>
        ))}
      </div>
      <Button type="submit" size="sm" disabled={pending || !changed}>
        {pending && <Loader2 className="animate-spin" />}
        Salvar limites
      </Button>
      <p className="text-xs text-muted-foreground">
        Padrão: 40 fotos, 5 vídeos (até 16 MB cada) e 20 links. 0 bloqueia novos
        cadastros. Baixar o limite não apaga o que a clínica já cadastrou, só
        impede novos.
      </p>
    </form>
  );
}

export function AdminDisconnectButton({ clinicId }: { clinicId: string }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="text-destructive hover:text-destructive"
        onClick={() => setOpen(true)}
      >
        <Unplug />
        Desconectar
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle>Desconectar o WhatsApp desta clínica?</DialogTitle>
          <DialogDescription>
            Cancela a inscrição nos avisos da conta, apaga o token e o PIN do
            Vault e pausa a assistente. A clínica pode conectar de novo pelo
            painel dela.
          </DialogDescription>
          <div className="mt-2 flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="outline">Cancelar</Button>
            </DialogClose>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await adminDisconnectWhatsapp(clinicId);
                  setOpen(false);
                  if (!result.ok) toast.error(result.error);
                  else toast.success("WhatsApp desconectado.");
                })
              }
            >
              {pending && <Loader2 className="animate-spin" />}
              Desconectar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * Exclusão definitiva da clínica. Pede o nome digitado para não apagar a clínica errada por um
 * clique; quem será apagado vem da página (admins e quem está em outra clínica ficam).
 */
export function DeleteClinicButton({
  clinicId,
  clinicName,
  people,
}: {
  clinicId: string;
  clinicName: string;
  people: { email: string; keeps: boolean }[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [pending, startTransition] = useTransition();
  const matches = typed.trim() === clinicName.trim();
  return (
    <>
      <Button
        variant="outline"
        className="text-destructive hover:text-destructive"
        onClick={() => {
          setTyped("");
          setOpen(true);
        }}
      >
        <Trash2 />
        Excluir clínica
      </Button>
      <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
        <DialogContent>
          <DialogTitle>Excluir “{clinicName}” de vez?</DialogTitle>
          <DialogDescription>
            Apaga a clínica e tudo dela: conversas, contatos, funil, agenda,
            fotos, assinaturas e os tokens guardados. Se houver assinatura no
            Mercado Pago, ela é cancelada antes. Não dá para desfazer.
          </DialogDescription>
          {people.length > 0 && (
            <ul className="space-y-1 text-sm">
              {people.map((p) => (
                <li key={p.email} className="flex justify-between gap-3">
                  <span className="truncate">{p.email}</span>
                  <span className="shrink-0 text-muted-foreground">
                    {p.keeps ? "login fica" : "login apagado"}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="space-y-2">
            <Label htmlFor="confirm-clinic-name">
              Para confirmar, digite o nome da clínica
            </Label>
            <Input
              id="confirm-clinic-name"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={clinicName}
              autoComplete="off"
            />
          </div>
          <div className="mt-2 flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="outline" disabled={pending}>
                Cancelar
              </Button>
            </DialogClose>
            <Button
              variant="destructive"
              disabled={!matches || pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await deleteClinic(clinicId, typed);
                  if (!result.ok) {
                    toast.error(result.error);
                    return;
                  }
                  setOpen(false);
                  toast.success(result.message ?? "Clínica excluída.");
                  router.replace("/admin");
                })
              }
            >
              {pending && <Loader2 className="animate-spin" />}
              Excluir de vez
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
