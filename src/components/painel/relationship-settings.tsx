"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { saveRelationshipSettings } from "@/app/(painel)/painel/avisos/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

type Settings = {
  feedbackEnabled: boolean;
  googleReviewUrl: string;
  birthdayEnabled: boolean;
  birthdayMessage: string;
};

/** Pós-atendimento com nota e link do Google, e parabéns de aniversário. */
export function RelationshipSettingsForm({
  initial,
  feedbackTemplate,
  birthdayTemplate,
}: {
  initial: Settings;
  /** A mensagem pronta já foi aprovada pela Meta? */
  feedbackTemplate: boolean;
  birthdayTemplate: boolean;
}) {
  const [v, setV] = useState(initial);
  const [pending, startTransition] = useTransition();
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setV((s) => ({ ...s, [key]: value }));

  const save = () =>
    startTransition(async () => {
      const result = await saveRelationshipSettings(v);
      if (!result.ok) toast.error(result.error);
      else toast.success("Salvo.");
    });

  const missing = (ok: boolean, name: string) =>
    ok ? null : (
      <p className="text-xs text-amber-700 dark:text-amber-400">
        A mensagem pronta “{name}” ainda não está aprovada pela Meta. Crie em{" "}
        <Link href="/painel/mensagens" className="underline underline-offset-4">
          Mensagens prontas
        </Link>{" "}
        (botão “Criar as mensagens da LumenzIA”). Até lá, nada é enviado.
      </p>
    );

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-medium">Pós-atendimento</p>
            <p className="text-sm text-muted-foreground">
              No dia seguinte ao horário, a assistente pergunta pelo WhatsApp
              como foi, com uma nota de 1 a 5. Nota 4 ou 5 recebe o link para
              avaliar a clínica no Google; nota 1 a 3 chama a equipe. Quem foi
              marcado como “faltou” não recebe.
            </p>
          </div>
          <Switch
            checked={v.feedbackEnabled}
            onCheckedChange={(c) => set("feedbackEnabled", c)}
            aria-label="Ligar o pós-atendimento"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="google-review">Link de avaliação do Google</Label>
          <Input
            id="google-review"
            value={v.googleReviewUrl}
            onChange={(e) => set("googleReviewUrl", e.target.value)}
            placeholder="https://g.page/r/..."
            inputMode="url"
          />
          <p className="text-xs text-muted-foreground">
            No Perfil da Empresa no Google: “Pedir avaliações” › copiar o link.
          </p>
        </div>
        {v.feedbackEnabled &&
          missing(feedbackTemplate, "Como foi o atendimento")}
      </section>

      <section className="space-y-3 border-t pt-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-medium">Parabéns de aniversário</p>
            <p className="text-sm text-muted-foreground">
              No dia do aniversário, às 9h, para quem informou a data de
              nascimento (uma vez por ano, nunca para quem pediu para não
              receber mensagens). É uma mensagem de marketing: a Meta cobra por
              ela.
            </p>
          </div>
          <Switch
            checked={v.birthdayEnabled}
            onCheckedChange={(c) => set("birthdayEnabled", c)}
            aria-label="Ligar o parabéns de aniversário"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="birthday-message">
            Mensagem da clínica (opcional)
          </Label>
          <Textarea
            id="birthday-message"
            value={v.birthdayMessage}
            onChange={(e) => set("birthdayMessage", e.target.value)}
            maxLength={300}
            rows={2}
            placeholder="Neste mês você tem 10% de desconto em qualquer procedimento."
          />
          <p className="text-xs text-muted-foreground">
            Vai no meio do parabéns: “Feliz aniversário, Ana! 🎉 Toda a equipe
            da clínica deseja um dia muito especial para você.{" "}
            <em>{v.birthdayMessage.trim() || "[sua mensagem]"}</em> Um abraço!”
          </p>
        </div>
        {v.birthdayEnabled && (
          <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
            <strong className="font-medium">LGPD:</strong> a data de nascimento
            foi informada para o agendamento. Para usá-la no parabéns, a clínica
            precisa ter a autorização do paciente (por exemplo, na ficha de
            cadastro ou no termo de consentimento). Quem responder SAIR deixa de
            receber.
          </p>
        )}
        {v.birthdayEnabled &&
          missing(birthdayTemplate, "Parabéns de aniversário")}
      </section>

      <Button onClick={save} disabled={pending}>
        {pending && <Loader2 className="animate-spin" />}
        Salvar
      </Button>
    </div>
  );
}
