import Link from "next/link";
import { CalendarX2 } from "lucide-react";

import { formatDate, formatTime } from "@/lib/format";
import { getRecessConflicts } from "@/lib/painel/data";

const brDay = (day: string) => day.split("-").reverse().join("/");

/**
 * Agendamentos que já estavam marcados dentro do recesso: a equipe precisa remarcar (a
 * assistente não marca mais nada no período, mas não mexe nos que já existiam).
 */
export async function RecessConflicts({ link = false }: { link?: boolean }) {
  const conflicts = await getRecessConflicts();
  if (!conflicts?.appointments.length) return null;
  const { start, end, appointments } = conflicts;
  const n = appointments.length;
  return (
    <div
      role="status"
      className="mb-6 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm"
    >
      <p className="flex items-center gap-2 font-medium">
        <CalendarX2 className="size-4 shrink-0 text-destructive" aria-hidden />
        {n === 1
          ? "1 agendamento cai no recesso e precisa ser remarcado"
          : `${n} agendamentos caem no recesso e precisam ser remarcados`}
      </p>
      <p className="mt-1 text-muted-foreground">
        O recesso vai de {brDay(start)} a {brDay(end)}. Fale com cada paciente
        para remarcar (ou cancelar) antes do recesso.
        {link && (
          <>
            {" "}
            <Link href="/painel/horarios" className="underline">
              Ver o recesso em Horários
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
