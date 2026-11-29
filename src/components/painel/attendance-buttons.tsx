"use client";

import { useOptimistic, useTransition } from "react";
import { Check, X } from "lucide-react";
import { toast } from "sonner";

import { markAttendance } from "@/app/(painel)/painel/actions";
import { cn } from "@/lib/utils";

type Attendance = "compareceu" | "faltou" | null;

/** Veio / faltou de um horário que já passou. Clicar de novo no marcado desfaz. */
export function AttendanceButtons({
  id,
  value,
}: {
  id: number;
  value: Attendance;
}) {
  const [optimistic, setOptimistic] = useOptimistic<Attendance>(value);
  const [pending, startTransition] = useTransition();

  const set = (next: Attendance) =>
    startTransition(async () => {
      const target = optimistic === next ? null : next;
      setOptimistic(target);
      const result = await markAttendance({ id, value: target });
      if (!result.ok) toast.error(result.error);
      else toast.success(result.message);
    });

  return (
    <span className="flex shrink-0 gap-1" role="group" aria-label="Presença">
      <button
        type="button"
        disabled={pending}
        onClick={() => set("compareceu")}
        aria-pressed={optimistic === "compareceu"}
        className={cn(
          "flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors",
          optimistic === "compareceu"
            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
            : "text-muted-foreground hover:border-emerald-500/40",
        )}
      >
        <Check className="size-3" />
        Veio
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() => set("faltou")}
        aria-pressed={optimistic === "faltou"}
        className={cn(
          "flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors",
          optimistic === "faltou"
            ? "border-destructive/40 bg-destructive/10 text-destructive"
            : "text-muted-foreground hover:border-destructive/40",
        )}
      >
        <X className="size-3" />
        Faltou
      </button>
    </span>
  );
}
