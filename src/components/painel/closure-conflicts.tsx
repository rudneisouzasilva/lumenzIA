import Link from "next/link";
import { CalendarX2 } from "lucide-react";

import { formatDate, formatTime } from "@/lib/format";
import { getClosureConflicts } from "@/lib/painel/data";

/**
 * Agendamentos que já estavam marcados num dia em que a clínica vai fechar: a equipe precisa
 * remarcar (a assistente não marca mais nada nesses dias, mas não mexe nos que já existiam).
 */
export async function ClosureConflicts({ link = false }: { link?: boolean }) {
  const appointments = await getClosureConflicts();
  if (!appointments.length) return null;
  const n = appointments.length;
  return (
    <div
      role="status"
      className="mb-6 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm"
    >
      <p className="flex items-center gap-2 font-medium">
        <CalendarX2 className="size-4 shrink-0 text-destructive" aria-hidden />
        {n === 1
          ? "1 agendamento cai num dia em que a clínica vai fechar e precisa ser remarcado"
          : `${n} agendamentos caem em dias em que a clínica vai fechar e precisam ser remarcados`}
      </p>
      <p className="mt-1 text-muted-foreground">
        Fale com cada paciente para remarcar (ou cancelar).
        {link && (
          <>
            {" "}
            <Link href="/painel/horarios" className="underline">
              Ver os dias fechados em Horários
            </Link>
          </>
        )}
      </p>
      <ul className="mt-3 grid gap-1.5">
        {appointments.map((a) => (
          <li key={a.id}>
            <span className="font-medium">
              {formatDate(a.starts_at)}, {formatTime(a.starts_at)}
            </span>{" "}
            · {a.patient_name || "Paciente"}
            {a.procedure_name && ` · ${a.procedure_name}`}
            {a.professional_name && ` · ${a.professional_name}`}
          </li>
        ))}
      </ul>
    </div>
  );
}
