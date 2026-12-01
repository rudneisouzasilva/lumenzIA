import { Suspense } from "react";
import type { Metadata } from "next";
import { MessageCircleQuestion } from "lucide-react";

import { ListEditor } from "@/components/painel/list-editor";
import { PageHeader, PanelSkeleton } from "@/components/painel/page";
import { PageTabs } from "@/components/painel/page-tabs";
import { getListItems } from "@/lib/painel/data";

export const metadata: Metadata = { title: "Perguntas frequentes" };

export default function FaqsPage() {
  return (
    <>
      <PageTabs group="conhecimento" />
      <PageHeader
        icon={MessageCircleQuestion}
        title="Perguntas frequentes"
        description="As dúvidas que mais chegam no WhatsApp e no Instagram e como a clínica responde. A assistente usa estas respostas primeiro, mas as Regras de comportamento (em Assistente) valem acima delas: se uma resposta daqui contradizer uma regra, a assistente segue a regra."
      />
      <Suspense fallback={<PanelSkeleton />}>
        <Items />
      </Suspense>
    </>
  );
}

async function Items() {
  return <ListEditor kind="faqs" initialItems={await getListItems("faqs")} />;
}
