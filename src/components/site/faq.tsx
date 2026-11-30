import Link from "next/link";

import { Reveal } from "@/components/site/reveal";
import { aiProviderLabel } from "@/lib/ai/provider";
import { SectionHeading } from "@/components/site/section-heading";
import { WHATSAPP_FEES } from "@/components/site/whatsapp-fees";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

const faqs: { q: string; a: React.ReactNode }[] = [
  {
    q: "A assistente pode passar um preço errado?",
    a: "Ela só usa o que você cadastrou. Sem a informação, diz que vai confirmar com a equipe. Mesmo assim, recomendamos testar no painel antes de ativar.",
  },
  {
    q: "Preciso trocar o número de WhatsApp da clínica?",
    a: "O número precisa estar ativo na API oficial do WhatsApp Business (Meta). Nossa equipe ajuda nesse passo; se tiver dúvida, fale com a gente pelo WhatsApp.",
  },
  {
    q: "Funciona no Instagram também?",
    a: "Sim. A assistente responde o Direct e chama no privado quem comenta nos posts da clínica. Pelo Instagram ela só responde quem escreveu primeiro, por regra da Meta.",
  },
  {
    q: "E quando o paciente quer falar com uma pessoa?",
    a: "A assistente avisa a sua equipe na hora. Pelo painel, alguém assume a conversa e responde direto, e depois pode devolver o atendimento para a IA.",
  },
  {
    q: "Como funciona o pagamento?",
    a: "Online, pelo Mercado Pago, com renovação automática todo mês. O painel é liberado assim que o pagamento é confirmado.",
  },
  {
    q: "Tem algum custo além do plano?",
    a: `Só as tarifas do WhatsApp, que a Meta cobra direto da clínica. As primeiras ${WHATSAPP_FEES.freeMonthly} respostas do mês são grátis; depois, cerca de ${WHATSAPP_FEES.service} por mensagem, e cerca de ${WHATSAPP_FEES.marketing} nas mensagens de relacionamento (retomada e aniversário), que você pode desligar. Numa clínica de porte médio, costuma dar ${WHATSAPP_FEES.typicalMonthly} por mês. Instagram e Google Agenda não têm custo.`,
  },
  {
    q: "Posso cancelar quando quiser?",
    a: "Sim. Você cancela a renovação a qualquer momento pelo painel. O acesso continua até o fim do período que você já pagou, sem cobrança surpresa depois disso.",
  },
  {
    q: "E os dados dos meus pacientes?",
    a: (
      <>
        As conversas ficam no painel, com acesso restrito à sua clínica. Para
        gerar as respostas, o texto da conversa é processado pela inteligência
        artificial ({aiProviderLabel()}). Os detalhes estão na{" "}
        <Link
          href="/privacidade"
          className="text-primary underline underline-offset-4"
        >
          Política de Privacidade
        </Link>
        .
      </>
    ),
  },
];

export function Faq() {
  return (
    <section id="perguntas" className="scroll-mt-20 py-24">
      <div className="mx-auto w-full max-w-3xl px-4 sm:px-6">
        <SectionHeading eyebrow="Perguntas" title="Perguntas frequentes" />
        <Reveal>
          <Accordion
            type="single"
            collapsible
            className="rounded-2xl border bg-card/70 px-6 shadow-sm"
          >
            {faqs.map((item) => (
              <AccordionItem key={item.q} value={item.q}>
                <AccordionTrigger className="text-base">
                  {item.q}
                </AccordionTrigger>
                <AccordionContent className="text-base text-muted-foreground">
                  {item.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </Reveal>
      </div>
    </section>
  );
}
