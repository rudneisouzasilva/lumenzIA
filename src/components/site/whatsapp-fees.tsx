import { Info } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * Tarifas que a Meta cobra direto da clínica pelo WhatsApp (fora do plano). Valores aproximados
 * da tabela da Meta para o Brasil; confira a tabela oficial se a Meta mudar os preços.
 */
export const WHATSAPP_FEES = {
  freeMonthly: "1.000",
  service: "R$ 0,04",
  marketing: "R$ 0,32",
  typicalMonthly: "R$ 40 a R$ 80",
};

/** Aviso, junto dos planos, de que as tarifas do WhatsApp são pagas pela clínica à Meta. */
export function WhatsappFeesNote({ className }: { className?: string }) {
  const f = WHATSAPP_FEES;
  return (
    <aside
      className={cn(
        "rounded-2xl border bg-card/60 p-5 text-sm text-muted-foreground sm:p-6",
        className,
      )}
    >
      <p className="flex items-center gap-2 font-medium text-foreground">
        <Info className="size-4 shrink-0 text-primary" />
        Tarifas do WhatsApp (pagas pela clínica direto à Meta)
      </p>
      <p className="mt-2">
        O plano cobre a LumenzIA. Além dele, a Meta, dona do WhatsApp, cobra
        pelas mensagens enviadas pelo número da clínica, no cartão cadastrado
        pela clínica na conta dela na Meta:
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        <li>
          As primeiras {f.freeMonthly} respostas do mês são grátis. Depois,
          cerca de {f.service} por resposta da assistente, lembrete de horário
          ou aviso.
        </li>
        <li>
          Mensagens de relacionamento (retomar conversas paradas e parabéns de
          aniversário) custam cerca de {f.marketing} cada. Você liga ou desliga
          cada uma no painel.
        </li>
        <li>
          Instagram, Google Agenda e as mensagens que os pacientes enviam não
          têm custo.
        </li>
      </ul>
      <p className="mt-2">
        Numa clínica de porte médio isso costuma dar {f.typicalMonthly} por mês.
        Valores aproximados da tabela da Meta para o Brasil, que pode mudar.
      </p>
    </aside>
  );
}
