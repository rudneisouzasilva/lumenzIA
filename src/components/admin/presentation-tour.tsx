"use client";

import {
  ArrowRightLeft,
  BellRing,
  CalendarCheck,
  CheckCircle2,
  Circle,
  Search,
  Send,
  Smartphone,
  Star,
} from "lucide-react";
import { motion } from "motion/react";

import { NAV_FOOTER, NAV_SECTIONS } from "@/components/painel/nav";
import { LogoMark } from "@/components/site/logo";
import { cn } from "@/lib/utils";

import { Pop, type Slide } from "./presentation-parts";

/**
 * Passeio pelo painel da clínica (segunda apresentação da aba Apresentação): uma tela por área do
 * menu, com o menu de verdade ao lado e o item da vez em destaque. Tudo com dados inventados.
 */

/** Painel em miniatura: o menu real (nav.ts) à esquerda e o conteúdo de exemplo à direita. */
function PanelMock({
  active,
  clinic,
  children,
}: {
  /** Endereços em destaque no menu (ex.: "/painel/funil"). Vazio destaca o menu inteiro. */
  active: string[];
  clinic: string;
  children: React.ReactNode;
}) {
  const all = active.length === 0;
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.05 }}
      className="flex overflow-hidden rounded-2xl border bg-card text-left shadow-2xl shadow-primary/10"
    >
      <div className="hidden w-44 shrink-0 flex-col border-r bg-muted/30 px-2 py-3 sm:flex">
        <span className="mb-3 flex items-center gap-1.5 px-2 font-display text-sm font-semibold">
          <LogoMark className="size-5 shrink-0" />
          Lumenz<span className="-ml-1.5 text-primary">IA</span>
        </span>
        <div className="space-y-2.5">
          {NAV_SECTIONS.map((section) => (
            <div key={section.title}>
              <p className="mb-0.5 px-2 text-[9px] font-medium tracking-wide text-muted-foreground uppercase">
                {section.title}
              </p>
              {section.items.map((item) => (
                <MenuRow
                  key={item.href}
                  label={item.label}
                  icon={item.icon}
                  on={all || active.includes(item.href)}
                  dim={!all}
                />
              ))}
            </div>
          ))}
          <div className="border-t pt-2">
            {NAV_FOOTER.map((item) => (
              <MenuRow
                key={item.href}
                label={item.label}
                icon={item.icon}
                on={all || active.includes(item.href)}
                dim={!all}
              />
            ))}
          </div>
        </div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex h-9 items-center gap-2 border-b px-3 text-[11px] text-muted-foreground">
          <span className="truncate font-medium text-foreground">
            {clinic || "Clínica Aurora"}
          </span>
          <span className="ml-auto flex items-center gap-1 rounded-md border px-2 py-0.5">
            <Search className="size-3" /> Buscar… Ctrl K
          </span>
        </div>
        <div className="p-3 sm:p-4">{children}</div>
      </div>
    </motion.div>
  );
}

function MenuRow({
  label,
  icon: Icon,
  on,
  dim,
}: {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  on: boolean;
  dim: boolean;
}) {
  return (
    <span
      className={cn(
        "flex h-6 items-center gap-1.5 rounded-md px-2 text-[11px] transition-colors",
        on && dim
          ? "bg-primary/15 font-medium text-primary ring-1 ring-primary/30"
          : on
            ? "text-foreground"
            : "text-muted-foreground/50",
      )}
    >
      <Icon className="size-3 shrink-0" />
      <span className="truncate">{label}</span>
    </span>
  );
}

function Card({
  title,
  children,
  className,
  delay = 0.2,
}: {
  title?: string;
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <Pop
      delay={delay}
      className={cn("rounded-xl border bg-background/60 p-3", className)}
    >
      {title && <p className="mb-2 text-xs font-semibold">{title}</p>}
      {children}
    </Pop>
  );
}

function Line({
  children,
  right,
}: {
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2 border-b py-1.5 text-[11px] last:border-0">
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {right && <span className="shrink-0 text-muted-foreground">{right}</span>}
    </div>
  );
}

function Tabs({ items, active = 0 }: { items: string[]; active?: number }) {
  return (
    <div className="mb-3 flex gap-1 overflow-hidden rounded-lg bg-muted/60 p-0.5 text-[11px]">
      {items.map((t, i) => (
        <span
          key={t}
          className={cn(
            "truncate rounded-md px-2 py-1",
            i === active
              ? "bg-background font-medium shadow-sm"
              : "text-muted-foreground",
          )}
        >
          {t}
        </span>
      ))}
    </div>
  );
}

function Toggle({ on = true }: { on?: boolean }) {
  return (
    <span
      className={cn(
        "relative inline-block h-3.5 w-6 rounded-full",
        on ? "bg-primary" : "bg-muted-foreground/30",
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 size-2.5 rounded-full bg-white",
          on ? "right-0.5" : "left-0.5",
        )}
      />
    </span>
  );
}

/* ---------------------------------------------------------------------------------------------- */

export const TOUR_SLIDES: Slide[] = [
  {
    eyebrow: "Passeio pelo painel",
    title: (c) =>
      c.clinic ? `O painel da ${c.clinic}` : "O painel da sua clínica",
    text: "Tudo o que a assistente faz e tudo o que ela sabe fica aqui. O menu é dividido em seis partes, e cada pessoa da equipe vê só as telas que a dona liberar.",
    bullets: [
      "Funciona no computador e no celular",
      "Busca rápida para achar qualquer tela ou paciente",
    ],
    tip: "Mostre o menu inteiro de uma vez e diga que vai passar por cada parte rapidamente.",
    visual: (c) => (
      <PanelMock active={[]} clinic={c.clinic}>
        <div className="grid grid-cols-2 gap-2">
          {NAV_SECTIONS.map((s, i) => (
            <Card key={s.title} title={s.title} delay={0.15 + i * 0.08}>
              <p className="text-[11px] text-muted-foreground">
                {s.items.map((it) => it.label).join(" · ")}
              </p>
            </Card>
          ))}
        </div>
      </PanelMock>
    ),
  },
  {
    eyebrow: "Dia a dia · Início",
    title: () => "O dia da clínica numa tela só",
    text: "A agenda de hoje, as conversas em que a assistente chamou a equipe e os lembretes enviados. Na primeira vez, um passo a passo mostra o que falta configurar.",
    tip: "É a tela que a recepção abre de manhã.",
    visual: (c) => (
      <PanelMock active={["/painel"]} clinic={c.clinic}>
        <div className="grid gap-2 sm:grid-cols-2">
          <Card title="Agenda de hoje">
            <Line right="09:30">Patrícia L. · Limpeza de pele</Line>
            <Line right="11:00">Juliana R. · Botox</Line>
            <Line right="15:00">Mariana S. · Avaliação</Line>
          </Card>
          <Card title="Precisam de você" delay={0.3}>
            <Line right="agora">
              <span className="mr-1 inline-block size-1.5 rounded-full bg-amber-500" />
              Carla M. pediu uma atendente
            </Line>
            <Line right="12 min">Fernanda A. · dúvida sobre pagamento</Line>
          </Card>
          <Card title="Passo a passo" className="sm:col-span-2" delay={0.4}>
            {[
              ["Conectar o WhatsApp", true],
              ["Conectar a agenda", true],
              ["Cadastrar procedimentos", true],
              ["Testar a assistente", false],
            ].map(([label, done]) => (
              <span
                key={label as string}
                className="mr-3 inline-flex items-center gap-1 text-[11px]"
              >
                {done ? (
                  <CheckCircle2 className="size-3.5 text-emerald-500" />
                ) : (
                  <Circle className="size-3.5 text-muted-foreground" />
                )}
                {label}
              </span>
            ))}
          </Card>
        </div>
      </PanelMock>
    ),
  },
  {
    eyebrow: "Dia a dia · Conversas",
    title: () => "Acompanhe tudo ao vivo e assuma quando quiser",
    text: "Todas as conversas do WhatsApp e do Instagram, com o que a assistente respondeu. Um clique para assumir, outro para devolver para a IA.",
    tip: "Reforce que ninguém perde o controle: a equipe pode entrar em qualquer conversa.",
    visual: (c) => (
      <PanelMock active={["/painel/atendimento"]} clinic={c.clinic}>
        <div className="grid gap-2 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <Card>
            <Line right="WhatsApp">
              <strong>Carla M.</strong>
            </Line>
            <Line right="Instagram">Juliana R.</Line>
            <Line right="WhatsApp">Patrícia L.</Line>
            <Line right="WhatsApp">Fernanda A.</Line>
          </Card>
          <Card delay={0.3}>
            <div className="space-y-1.5 text-[11px]">
              <p className="w-fit max-w-[85%] rounded-lg bg-muted px-2 py-1">
                Oi! Posso falar com uma atendente?
              </p>
              <p className="ml-auto w-fit max-w-[85%] rounded-lg bg-primary/15 px-2 py-1">
                Claro! Já chamei a equipe, alguém responde em instantes. 😊
              </p>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <span className="rounded-md bg-primary px-2 py-1 text-[11px] font-medium text-primary-foreground">
                Assumir conversa
              </span>
              <span className="flex items-center gap-1 rounded-md border px-2 py-1 text-[11px]">
                <ArrowRightLeft className="size-3" /> Devolver para a IA
              </span>
            </div>
          </Card>
        </div>
      </PanelMock>
    ),
  },
  {
    eyebrow: "Dia a dia · Funil",
    title: () => "Cada paciente na etapa certa",
    text: "A LumenzIA move os contatos sozinha, do primeiro oi ao comparecimento. Na aba Para retomar ficam as pessoas interessadas que ainda não agendaram.",
    bullets: ["Arraste para ajustar", "Importe ou exporte a lista"],
    tip: "Se a clínica controla contatos em caderno ou planilha, mostre que isso some.",
    visual: (c) => (
      <PanelMock active={["/painel/funil"]} clinic={c.clinic}>
        <Tabs items={["Quadro", "Para retomar"]} />
        <div className="grid grid-cols-4 gap-1.5">
          {[
            ["Novo contato", "bg-sky-500", ["Bruna T.", "Rafaela P."]],
            ["Em conversa", "bg-violet-500", ["Carla M."]],
            ["Interessado", "bg-amber-500", ["Juliana R.", "Fernanda A."]],
            ["Agendado", "bg-emerald-500", ["Patrícia L.", "Mariana S."]],
          ].map(([name, color, people], i) => (
            <Card key={name as string} className="p-1.5" delay={0.2 + i * 0.08}>
              <p className="mb-1 flex items-center gap-1 text-[10px] font-medium">
                <span
                  className={cn("size-1.5 rounded-full", color as string)}
                />
                <span className="truncate">{name}</span>
              </p>
              {(people as string[]).map((p) => (
                <p
                  key={p}
                  className="mb-1 truncate rounded border bg-card px-1 py-1 text-[10px]"
                >
                  {p}
                </p>
              ))}
            </Card>
          ))}
        </div>
      </PanelMock>
    ),
  },
  {
    eyebrow: "Resultados · Relatórios",
    title: () => "Números, análise da IA e motivos de contato",
    text: "Quantas conversas a assistente atendeu e como terminaram. Uma vez por mês a IA lê o atendimento e sugere o que melhorar. Toda segunda chega um resumo por e-mail.",
    tip: "Os números são de exemplo. Com a clínica usando, ela vê os próprios.",
    visual: (c) => (
      <PanelMock active={["/painel/relatorios"]} clinic={c.clinic}>
        <Tabs items={["Números", "Análise da IA", "Motivos de contato"]} />
        <div className="grid grid-cols-3 gap-2">
          {[
            ["Conversas", "128"],
            ["Agendaram", "41"],
            ["Fora do horário", "46%"],
          ].map(([l, v], i) => (
            <Card key={l} delay={0.2 + i * 0.08}>
              <p className="text-[10px] text-muted-foreground">{l}</p>
              <p className="font-display text-xl font-semibold">{v}</p>
            </Card>
          ))}
        </div>
        <Card className="mt-2" delay={0.45}>
          <div className="flex h-16 items-end gap-1">
            {[38, 52, 45, 61, 57, 30, 22].map((v, i) => (
              <motion.span
                key={i}
                className="flex-1 rounded-t bg-primary/80"
                initial={{ height: 0 }}
                animate={{ height: `${(v / 61) * 100}%` }}
                transition={{ delay: 0.5 + i * 0.05 }}
              />
            ))}
          </div>
          <p className="mt-1 text-center text-[10px] text-muted-foreground">
            Números ilustrativos
          </p>
        </Card>
      </PanelMock>
    ),
  },
  {
    eyebrow: "Assistente · Testar",
    title: () => "Converse com a assistente antes de ligar",
    text: "Fale como se fosse um paciente e veja a resposta exatamente como sairia no WhatsApp ou no Instagram, usando tudo o que está salvo no painel.",
    tip: "Se der tempo, abra o Testar assistente de verdade e deixe a pessoa perguntar algo.",
    visual: (c) => (
      <PanelMock active={["/painel/testar"]} clinic={c.clinic}>
        <Tabs items={["WhatsApp", "Instagram"]} />
        <div className="space-y-2 text-[11px]">
          <Pop
            delay={0.3}
            className="ml-auto w-fit max-w-[80%] rounded-lg bg-primary/15 px-2.5 py-1.5"
          >
            Quanto custa o botox?
          </Pop>
          <Pop
            delay={1}
            className="w-fit max-w-[85%] rounded-lg bg-muted px-2.5 py-1.5"
          >
            O botox sai a partir de R$ 900, e o valor certinho é confirmado na
            avaliação. Quer que eu veja um horário para você?
          </Pop>
          <Pop
            delay={1.6}
            className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-muted-foreground"
          >
            Escreva como paciente…
            <Send className="ml-auto size-3.5 text-primary" />
          </Pop>
        </div>
      </PanelMock>
    ),
  },
  {
    eyebrow: "Assistente · Personalidade e conhecimento",
    title: () => "O que a assistente sabe e como ela fala",
    text: "Nome e jeito de falar, informações da clínica, perguntas frequentes, fotos e exemplos de conversas antigas. O Preencher com IA lê o site ou a tabela de preços e adianta quase tudo.",
    bullets: [
      "Roteiro: o que perguntar ao paciente antes de agendar",
      "Quais dados pedir no agendamento",
    ],
    tip: "Quanto mais completo, menos a assistente precisa chamar a equipe.",
    visual: (c) => (
      <PanelMock
        active={["/painel/assistente", "/painel/faqs", "/painel/perguntas"]}
        clinic={c.clinic}
      >
        <Tabs
          items={[
            "Perguntas frequentes",
            "Fotos e vídeos",
            "Links",
            "Exemplos de conversa",
          ]}
        />
        <div className="grid gap-2 sm:grid-cols-2">
          <Card title="Identidade">
            <Line right="Luna">Nome da assistente</Line>
            <Line right="Acolhedor">Jeito de falar</Line>
            <Line right="Às vezes">Emojis</Line>
          </Card>
          <Card title="Perguntas frequentes" delay={0.3}>
            <Line>Vocês têm estacionamento?</Line>
            <Line>Aceitam cartão em quantas vezes?</Line>
            <Line>Quanto tempo dura o botox?</Line>
          </Card>
        </div>
      </PanelMock>
    ),
  },
  {
    eyebrow: "Clínica",
    title: () => "Procedimentos, profissionais e horários",
    text: "O que a clínica faz, quanto custa e quanto tempo leva, quem atende cada procedimento e os horários de funcionamento, com feriados e dias fechados.",
    tip: "Pergunte quantos profissionais a clínica tem. A assistente pergunta com quem o paciente prefere ser atendido.",
    visual: (c) => (
      <PanelMock
        active={[
          "/painel/procedimentos",
          "/painel/profissionais",
          "/painel/horarios",
        ]}
        clinic={c.clinic}
      >
        <div className="grid gap-2 sm:grid-cols-2">
          <Card title="Procedimentos" className="sm:col-span-2">
            <Line right="60 min · R$ 900">Botox</Line>
            <Line right="45 min · R$ 1.200">Preenchimento labial</Line>
            <Line right="30 min · grátis">Avaliação</Line>
          </Card>
          <Card title="Profissionais" delay={0.3}>
            <Line right="Botox, labial">Dra. Ana</Line>
            <Line right="Limpeza">Bianca</Line>
          </Card>
          <Card title="Horários" delay={0.4}>
            <Line right="9h às 19h">Seg a sex</Line>
            <Line right="9h às 13h">Sábado</Line>
          </Card>
        </div>
      </PanelMock>
    ),
  },
  {
    eyebrow: "Automações",
    title: () => "O que a LumenzIA manda sozinha",
    text: "Lembrete antes da consulta, aviso para a equipe quando alguém precisa de atendimento, retomada de quem não agendou, pedido de avaliação no Google e mensagem de aniversário.",
    tip: "Cada automação liga e desliga com um clique, e o texto pode ser ajustado.",
    visual: (c) => (
      <PanelMock
        active={["/painel/avisos", "/painel/retomadas", "/painel/mensagens"]}
        clinic={c.clinic}
      >
        <Card>
          {[
            [BellRing, "Lembrete 24 horas antes", true],
            [Send, "Avisar a equipe no celular", true],
            [CalendarCheck, "Retomar quem não agendou", true],
            [Star, "Pedir avaliação no Google", true],
            [Smartphone, "Mensagem de aniversário", false],
          ].map(([Icon, label, on], i) => {
            const I = Icon as typeof BellRing;
            return (
              <Pop
                key={label as string}
                delay={0.2 + i * 0.1}
                className="flex items-center gap-2 border-b py-2 text-[12px] last:border-0"
              >
                <I className="size-3.5 text-primary" />
                <span className="flex-1">{label as string}</span>
                <Toggle on={on as boolean} />
              </Pop>
            );
          })}
        </Card>
      </PanelMock>
    ),
  },
  {
    eyebrow: "Conexões",
    title: () => "WhatsApp, Instagram e agenda",
    text: "Cada conexão é feita por um botão, com o login da própria clínica. Se alguma cair, o painel avisa na hora.",
    tip: "A conexão é rápida e a LumenzIA acompanha. O Instagram ainda está em análise na Meta.",
    visual: (c) => (
      <PanelMock
        active={["/painel/whatsapp", "/painel/instagram", "/painel/agenda"]}
        clinic={c.clinic}
      >
        <div className="grid gap-2">
          {[
            ["WhatsApp", "(11) 9 0000-0000", "Conectado"],
            ["Instagram", "@clinica", "Conectado"],
            ["Agenda", "Google Agenda", "Conectada"],
          ].map(([name, detail, status], i) => (
            <Card key={name} delay={0.2 + i * 0.12}>
              <div className="flex items-center gap-2 text-[12px]">
                <span className="font-medium">{name}</span>
                <span className="text-muted-foreground">{detail}</span>
                <span className="ml-auto flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="size-3" /> {status}
                </span>
              </div>
            </Card>
          ))}
        </div>
      </PanelMock>
    ),
  },
  {
    eyebrow: "Sua conta",
    title: () => "Equipe, celular e assinatura",
    text: "Convide quem trabalha na clínica e escolha quais telas cada pessoa abre. Instale o painel no celular para receber avisos. A assinatura e o uso do plano ficam aqui também.",
    tip: "Feche perguntando quem da equipe vai usar o painel no dia a dia.",
    visual: (c) => (
      <PanelMock
        active={["/painel/conta", "/painel/equipe", "/assinatura"]}
        clinic={c.clinic}
      >
        <div className="grid gap-2 sm:grid-cols-2">
          <Card title="Equipe" className="sm:col-span-2">
            <Line right="Tudo">Você (dona)</Line>
            <Line right="Conversas, Funil, Início">Recepção</Line>
          </Card>
          <Card title="App no celular" delay={0.3}>
            <p className="text-[11px] text-muted-foreground">
              Avisos quando alguém precisa da equipe.
            </p>
          </Card>
          <Card title="Assinatura" delay={0.4}>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <motion.div
                className="h-full bg-primary"
                initial={{ width: 0 }}
                animate={{ width: "38%" }}
                transition={{ delay: 0.6 }}
              />
            </div>
            <p className="mt-1 text-[10px] text-muted-foreground">
              Uso do plano no mês
            </p>
          </Card>
        </div>
      </PanelMock>
    ),
  },
];
