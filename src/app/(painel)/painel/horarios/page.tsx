import { Suspense } from "react";
import type { Metadata } from "next";
import { CalendarClock } from "lucide-react";

import { HoursForm } from "@/components/painel/hours-form";
import { PageHeader, PanelCard, PanelSkeleton } from "@/components/painel/page";
import { ClosureConflicts } from "@/components/painel/closure-conflicts";
import { ClosuresManager } from "@/components/painel/closures-manager";
import { getClosures, getHours } from "@/lib/painel/data";

export const metadata: Metadata = { title: "Horários" };

export default function HoursPage() {
  return (
    <>
      <PageHeader
        icon={CalendarClock}
        title="Horários"
        description="Quando a clínica atende. A assistente usa isso para orientar o paciente e sugerir horários."
      />
      <Suspense fallback={null}>
        <ClosureConflicts />
      </Suspense>
      <Suspense fallback={<PanelSkeleton />}>
        <Form />
      </Suspense>
      <Suspense fallback={<PanelSkeleton />}>
        <Closures />
      </Suspense>
    </>
  );
}

async function Form() {
  return (
    <PanelCard>
      <HoursForm initial={await getHours()} />
    </PanelCard>
  );
}

async function Closures() {
  return (
    <PanelCard
      title="Dias fechados"
      description="Recesso, férias coletivas, feriado da cidade ou um dia pontual. Nesses dias a assistente não oferece nem marca nenhum horário."
      className="mt-6"
    >
      <ClosuresManager items={await getClosures()} />
    </PanelCard>
  );
}
