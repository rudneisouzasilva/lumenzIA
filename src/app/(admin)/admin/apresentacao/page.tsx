import { Suspense } from "react";
import type { Metadata } from "next";
import { Presentation } from "lucide-react";

import { PresentationLauncher } from "@/components/admin/presentation";
import { PageHeader, PanelSkeleton } from "@/components/painel/page";
import { getAdminContext } from "@/lib/admin/context";

export const metadata: Metadata = { title: "Apresentação" };

export default function PresentationPage() {
  return (
    <>
      <PageHeader
        icon={Presentation}
        title="Apresentação"
        description="Um passo a passo em tela cheia para mostrar a LumenzIA a uma clínica. Usa só dados de exemplo: nenhum paciente de verdade aparece."
      />
      <Suspense fallback={<PanelSkeleton />}>
        <Guarded />
      </Suspense>
    </>
  );
}

async function Guarded() {
  await getAdminContext("apresentacao");
  return <PresentationLauncher />;
}
