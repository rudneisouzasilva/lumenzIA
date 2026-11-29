"use client";

import { useState, useTransition } from "react";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";

import { saveAdminNote } from "@/app/(admin)/admin/actions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

/** Nota interna da equipe LumenzIA sobre a clínica. */
export function AdminNote({
  clinicId,
  initial,
  updated,
}: {
  clinicId: string;
  initial: string;
  /** "29/11/2026 12:30 por Rudnei", ou null se nunca foi salva. */
  updated: string | null;
}) {
  const [note, setNote] = useState(initial);
  const [pending, startTransition] = useTransition();
  const changed = note.trim() !== initial.trim();
  return (
    <div className="space-y-3">
      <Textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={5000}
        rows={4}
        placeholder="Combinados com a clínica: cortesia até março, desconto prometido, quem é o contato..."
        aria-label="Nota interna"
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          Só a equipe LumenzIA vê.{updated && ` Última alteração: ${updated}.`}
        </p>
        <Button
          size="sm"
          disabled={pending || !changed}
          onClick={() =>
            startTransition(async () => {
              const result = await saveAdminNote(clinicId, note);
              if (!result.ok) toast.error(result.error);
              else toast.success("Nota salva.");
            })
          }
        >
          {pending ? <Loader2 className="animate-spin" /> : <Save />}
          Salvar nota
        </Button>
      </div>
    </div>
  );
}
