"use client";

import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";

import { setWeeklySummary } from "@/app/(painel)/painel/actions";
import { Switch } from "@/components/ui/switch";

/** Liga ou desliga o resumo semanal por e-mail da dona. */
export function WeeklySummaryToggle({ on }: { on: boolean }) {
  const [optimistic, setOptimistic] = useOptimistic(on);
  const [pending, startTransition] = useTransition();
  return (
    <Switch
      checked={optimistic}
      disabled={pending}
      aria-label="Receber o resumo semanal por e-mail"
      onCheckedChange={(value) =>
        startTransition(async () => {
          setOptimistic(value);
          const result = await setWeeklySummary(value);
          if (!result.ok) toast.error(result.error);
          else
            toast.success(
              value
                ? "Combinado: o resumo chega toda segunda de manhã."
                : "Resumo semanal desligado.",
            );
        })
      }
    />
  );
}
