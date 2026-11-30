"use client";

import { useTransition } from "react";
import { Building, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { setInternalClinic } from "@/app/(admin)/admin/actions";
import { Button } from "@/components/ui/button";

/** Botão da ficha: marcar ou desmarcar a clínica interna da LumenzIA (só o dono principal). */
export function InternalClinicToggle({
  clinicId,
  internal,
}: {
  clinicId: string;
  internal: boolean;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant={internal ? "outline" : "default"}
      size="sm"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await setInternalClinic(clinicId, !internal);
          if (!result.ok) toast.error(result.error);
          else
            toast.success(
              internal
                ? "Deixou de ser a clínica interna. O acesso interno foi encerrado."
                : "Marcada como clínica interna da LumenzIA, sem cobrança.",
            );
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : <Building />}
      {internal ? "Desmarcar clínica interna" : "Marcar como clínica interna"}
    </Button>
  );
}
