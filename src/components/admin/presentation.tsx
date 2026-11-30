"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  CalendarCheck,
  CalendarClock,
  Camera,
  ChartColumn,
  CheckCheck,
  Clock,
  Headset,
  Lightbulb,
  Maximize,
  MessageSquareText,
  Minimize,
  Play,
  Repeat,
  Sparkles,
  Star,
  UserCheck,
  X,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

import { LogoMark } from "@/components/site/logo";
import { PhoneChat } from "@/components/site/phone-chat";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

import { Frame, Pop, type Deck, type Slide } from "./presentation-parts";
import { TOUR_SLIDES } from "./presentation-tour";

/**
 * Apresentação da LumenzIA para mostrar a uma clínica (aba Apresentação do /admin). Roda em tela
 * cheia, avança com as setas, espaço ou clique, e só usa dados inventados: nenhum paciente ou
 * clínica de verdade aparece. Cada passo traz uma dica do que falar, escondida por padrão.
 */

const SALES_SLIDES: Slide[] = [
  {
    eyebrow: "Apresentação",
    title: (c) =>
      c.clinic
        ? `Uma recepção que nunca dorme para a ${c.clinic}`
        : "Uma recepção que nunca dorme para a sua clínica",
    text: "A LumenzIA atende os pacientes no WhatsApp e no Instagram, tira dúvidas, marca na agenda e lembra do horário. A equipe acompanha tudo por um painel simples.",
    tip: "Abra perguntando como a clínica atende hoje: quem responde o WhatsApp, até que horas, e o que acontece com as mensagens da noite e do fim de semana.",
    visual: () => <Cover />,
  },
  {
    eyebrow: "O dia a dia de hoje",
    title: () => "Cada mensagem sem resposta é um paciente que vai embora",
    text: "Quem procura estética pesquisa várias clínicas ao mesmo tempo. Quem responde primeiro, e bem, costuma levar o agendamento.",
    tip: "Deixe a clínica contar as próprias dores. Pergunte quantas mensagens chegam por dia e quantas ficam para o dia seguinte.",
    visual: () => <ProblemCards />,
  },
  {
    eyebrow: "Atendimento 24 horas",
    title: () => "Responde na hora, de dia, de noite e no fim de semana",
    text: "A assistente conversa com o jeito da clínica e usa só o que vocês cadastraram: procedimentos, valores, endereço e horários. Quando não sabe, diz que vai confirmar com a equipe em vez de inventar.",
    bullets: [
      "WhatsApp e Instagram (Direct e comentários)",
      "Envia fotos de resultados quando o paciente pede",
      "Atende várias pessoas ao mesmo tempo",
    ],
    tip: "Mostre o horário da conversa: 22h47. É a hora em que ninguém da clínica está respondendo. O Instagram ainda está em análise na Meta: se perguntarem, diga que ele é liberado assim que a Meta aprovar.",
    visual: (c) => <PhoneChat clinicName={c.clinic || "Clínica Aurora"} />,
  },
  {
    eyebrow: "Agendamento automático",
    title: () => "Marca direto na agenda que a clínica já usa",
    text: "A assistente vê os horários livres, oferece opções ao paciente e marca sozinha. Funciona com Google Agenda e Clínica Experts.",
    bullets: [
      "Respeita os horários de cada profissional",
      "Pergunta com quem o paciente prefere ser atendido",
      "Pede os dados que a clínica escolher (nome, CPF, e-mail...)",
    ],
    tip: "Pergunte qual agenda a clínica usa hoje. Se for Google Agenda ou Clínica Experts, a conexão leva poucos minutos.",
    visual: () => <AgendaMock />,
  },
  {
    eyebrow: "Menos faltas",
    title: () => "Lembra o paciente e a equipe marca quem veio",
    text: "Um lembrete automático sai antes do horário, no tempo que a clínica escolher. Se o paciente não puder ir, a própria assistente ajuda a remarcar.",
    bullets: [
      "Lembrete pelo WhatsApp e por e-mail",
      "Botões Veio, Faltou e Remarcar no painel",
    ],
    tip: "Pergunte quantas faltas a clínica tem por semana. Cada falta é um horário perdido que poderia ter outro paciente.",
    visual: (c) => <ReminderMock clinic={c.clinic} />,
  },
  {
    eyebrow: "A equipe no controle",
    title: () => "Quando precisa de uma pessoa, a equipe é avisada na hora",
    text: "Tudo o que a assistente responde aparece no painel, ao vivo. Se o paciente pede um atendente ou é algo urgente, a equipe recebe um aviso, assume a conversa e devolve para a IA quando terminar.",
    bullets: [
      "Avisos no celular, pelo painel instalado",
      "Pausar a IA só no WhatsApp ou só no Instagram",
      "Cada pessoa da equipe vê só o que a dona liberar",
    ],
    tip: "Reforce que a clínica nunca perde o controle: dá para assumir qualquer conversa a qualquer momento.",
    visual: () => <InboxMock />,
  },
  {
    eyebrow: "Funil de pacientes",
    title: () => "Cada contato na etapa certa, sem planilha",
    text: "Do primeiro oi ao comparecimento, a LumenzIA move cada paciente sozinha. A equipe enxerga quem está interessado, quem agendou e quem veio.",
    bullets: [
      "Arraste para ajustar quando quiser",
      "Importe e exporte a lista de pacientes",
    ],
    tip: "Se a clínica usa caderno ou planilha para controlar os contatos, este é o momento de mostrar que isso acontece sozinho.",
    visual: () => <FunnelMock />,
  },
  {
    eyebrow: "Retomadas",
    title: () => "Volta a chamar quem não agendou",
    text: 'Quem disse "vou ver e te falo" recebe uma nova mensagem na data que pediu ou no prazo que a clínica escolher. A lista de oportunidades mostra quem tem mais chance de fechar.',
    tip: "É dinheiro que hoje fica parado na conversa. Pergunte se alguém da equipe tem tempo de chamar de volta quem sumiu.",
    visual: (c) => <FollowUpMock clinic={c.clinic} />,
  },
  {
    eyebrow: "Depois do atendimento",
    title: () => "Pede avaliação no Google e lembra do aniversário",
    text: "Depois da consulta, a LumenzIA pergunta como foi. Quem gostou recebe o link para avaliar a clínica no Google. No aniversário, sai uma mensagem carinhosa.",
    tip: "Mais avaliações no Google trazem mais pacientes novos, sem gastar com anúncio.",
    visual: (c) => <AfterCareMock clinic={c.clinic} />,
  },
  {
    eyebrow: "Resultados",
    title: () => "Números claros sobre o atendimento",
    text: "Quantas conversas a assistente atendeu, quantas viraram agendamento e por que os pacientes procuraram a clínica. Uma vez por mês, a IA analisa tudo e sugere o que melhorar.",
    bullets: ["Resumo semanal por e-mail toda segunda", "Exportar relatórios"],
    tip: "Os números da tela são só de exemplo. Diga que, com a clínica usando, ela vê os próprios números aqui.",
    visual: () => <ResultsMock />,
  },
  {
    eyebrow: "Do jeito da clínica",
    title: () => "Vocês ensinam, a assistente segue",
    text: "No painel a clínica cadastra o que a assistente pode dizer. Dá para colar conversas antigas para ela aprender o tom da equipe e testar tudo antes de ligar.",
    tip: "Se der tempo, abra o Testar assistente ou peça para a pessoa mandar uma mensagem para o WhatsApp de teste.",
    visual: () => <TeachMock />,
  },
  {
    eyebrow: "Como começar",
    title: (c) =>
      c.clinic ? `Próximos passos com a ${c.clinic}` : "Próximos passos",
    text: "Em pouco tempo a assistente já está atendendo. A LumenzIA acompanha a configuração junto com a clínica.",
    tip: "Feche combinando o próximo passo: data para conectar o WhatsApp e a agenda.",
    visual: () => <NextSteps />,
  },
];

/* ----------------------------------------------------------------------------------------------
 * Tela inicial (dentro do /admin) e a apresentação em tela cheia
 * -------------------------------------------------------------------------------------------- */

const DECKS: Deck[] = [
  {
    id: "comercial",
    label: "Apresentação comercial",
    description:
      "Mostra o que a LumenzIA resolve para a clínica, com foco em benefício.",
    when: "Para a primeira conversa, antes de a clínica fechar.",
    slides: SALES_SLIDES,
  },
  {
    id: "painel",
    label: "Passeio pelo painel",
    description:
      "Percorre todas as áreas do painel da clínica, de forma resumida.",
    when: "Para quem já fechou ou quer ver como é o dia a dia no painel.",
    slides: TOUR_SLIDES,
  },
];

export function PresentationLauncher() {
  const [clinic, setClinic] = useState("");
  const [deckId, setDeckId] = useState(DECKS[0].id);
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState(0);
  const deck = DECKS.find((d) => d.id === deckId) ?? DECKS[0];

  const launch = (from: number) => {
    setStart(from);
    setOpen(true);
    // Tela cheia precisa vir de um clique; se o navegador não deixar, segue na janela mesmo.
    document.documentElement.requestFullscreen?.().catch(() => {});
  };

  return (
    <div className="grid gap-6">
      <div
        role="radiogroup"
        aria-label="Qual apresentação"
        className="grid gap-3 sm:grid-cols-2"
      >
        {DECKS.map((d) => {
          const active = d.id === deck.id;
          return (
            <button
              key={d.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setDeckId(d.id)}
              className={cn(
                "rounded-2xl border bg-card p-5 text-left shadow-sm transition-colors",
                active
                  ? "border-primary ring-2 ring-primary/20"
                  : "hover:border-primary/40",
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="font-semibold">{d.label}</span>
                <span className="text-xs text-muted-foreground">
                  {d.slides.length} passos
                </span>
              </span>
              <span className="mt-1 block text-sm text-muted-foreground">
                {d.description}
              </span>
              <span className="mt-2 block text-xs text-primary">{d.when}</span>
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <div className="h-fit rounded-2xl border bg-card p-6 shadow-sm">
          <div className="grid gap-2">
            <Label htmlFor="apresentacao-clinica">
              Nome da clínica (opcional)
            </Label>
            <Input
              id="apresentacao-clinica"
              value={clinic}
              maxLength={40}
              placeholder="Ex.: Clínica Bella Pele"
              onChange={(e) => setClinic(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Aparece nos títulos e nas telas de exemplo.
            </p>
          </div>
          <Button className="mt-5 w-full" size="lg" onClick={() => launch(0)}>
            <Play /> Começar: {deck.label.toLowerCase()}
          </Button>
          <ul className="mt-5 space-y-1.5 text-xs text-muted-foreground">
            <li>Setas, espaço ou clique avançam. Esc sai.</li>
            <li>
              A tecla <kbd className="rounded border px-1">D</kbd> mostra ou
              esconde a dica do que falar.
            </li>
            <li>Tudo é exemplo: nenhum paciente de verdade aparece.</li>
          </ul>
        </div>

        <div className="rounded-2xl border bg-card p-6 shadow-sm">
          <h2 className="font-semibold">
            Roteiro: {deck.label} ({deck.slides.length} passos)
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Clique em um passo para começar dele.
          </p>
          <ol className="mt-4 grid gap-2">
            {deck.slides.map((s, i) => (
              <li key={`${deck.id}-${i}`}>
                <button
                  type="button"
                  onClick={() => launch(i)}
                  className="flex w-full gap-3 rounded-xl border bg-background/60 p-3 text-left transition-colors hover:border-primary/40 hover:bg-primary/5"
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                    {i + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">
                      {s.title({ clinic: clinic.trim() })}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      Dica: {s.tip}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>

      {open && (
        <PresentationPlayer
          slides={deck.slides}
          clinic={clinic.trim()}
          start={start}
          onClose={() => {
            setOpen(false);
            if (document.fullscreenElement)
              document.exitFullscreen?.().catch(() => {});
          }}
        />
      )}
    </div>
  );
}

function PresentationPlayer({
  slides,
  clinic,
  start,
  onClose,
}: {
  slides: Slide[];
  clinic: string;
  start: number;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(start);
  const [dir, setDir] = useState(1);
  const [showTip, setShowTip] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const reduceMotion = useReducedMotion();
  const last = slides.length - 1;

  const go = useCallback(
    (delta: number) => {
      setDir(delta);
      setIndex((i) => Math.min(Math.max(i + delta, 0), last));
    },
    [last],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (["ArrowRight", "PageDown", " ", "Enter"].includes(e.key)) {
        e.preventDefault();
        go(1);
      } else if (["ArrowLeft", "PageUp", "Backspace"].includes(e.key)) {
        e.preventDefault();
        go(-1);
      } else if (e.key.toLowerCase() === "d") setShowTip((v) => !v);
    };
    const onFs = () => setFullscreen(Boolean(document.fullscreenElement));
    onFs();
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFs);
    // A página de trás não rola enquanto a apresentação está aberta.
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFs);
      document.body.style.overflow = overflow;
    };
  }, [go, onClose]);

  const slide = slides[index];
  const ctx = { clinic };

  return (
    <div
      className="fixed inset-0 z-[80] flex flex-col overflow-hidden bg-background"
      role="dialog"
      aria-modal="true"
      aria-label="Apresentação da LumenzIA"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -top-48 left-1/2 size-[48rem] -translate-x-1/2 rounded-full bg-primary/10 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-40 -bottom-40 size-[32rem] rounded-full bg-glow/10 blur-3xl"
      />

      {/* Topo: marca, progresso e controles */}
      <div className="relative z-10 flex items-center gap-3 px-4 py-3 sm:px-8">
        <span className="flex items-center gap-2 font-display text-lg font-semibold tracking-tight">
          <LogoMark className="shrink-0" />
          <span className="hidden sm:inline">
            Lumenz<span className="text-primary">IA</span>
          </span>
        </span>
        <div className="mx-auto hidden items-center gap-1.5 md:flex">
          {slides.map((_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Ir para o passo ${i + 1}`}
              onClick={() => {
                setDir(i > index ? 1 : -1);
                setIndex(i);
              }}
              className={cn(
                "h-1.5 rounded-full transition-all",
                i === index
                  ? "w-8 bg-primary"
                  : i < index
                    ? "w-3 bg-primary/40"
                    : "w-3 bg-border",
              )}
            />
          ))}
        </div>
        <div className="ml-auto flex items-center gap-1 md:ml-0">
          <Button
            variant={showTip ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setShowTip((v) => !v)}
            title="Mostrar o que falar neste passo (tecla D)"
          >
            <Lightbulb />
            <span className="hidden sm:inline">Dica de fala</span>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={fullscreen ? "Sair da tela cheia" : "Tela cheia"}
            title={fullscreen ? "Sair da tela cheia" : "Tela cheia"}
            onClick={() =>
              fullscreen
                ? document.exitFullscreen?.().catch(() => {})
                : document.documentElement.requestFullscreen?.().catch(() => {})
            }
          >
            {fullscreen ? <Minimize /> : <Maximize />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Fechar apresentação"
            title="Fechar (Esc)"
            onClick={onClose}
          >
            <X />
          </Button>
        </div>
      </div>

      {/* Passo atual */}
      <div className="relative z-10 min-h-0 flex-1 overflow-y-auto">
        <AnimatePresence mode="wait" custom={dir} initial={false}>
          <motion.div
            key={index}
            custom={dir}
            initial={
              reduceMotion ? { opacity: 0 } : { opacity: 0, x: dir * 60 }
            }
            animate={{ opacity: 1, x: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: dir * -60 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
            className="mx-auto grid min-h-full w-full max-w-7xl items-center gap-8 px-4 py-6 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-14"
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold tracking-wide text-primary uppercase">
                {slide.eyebrow}
              </p>
              <h2 className="mt-3 font-display text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl xl:text-5xl">
                {slide.title(ctx)}
              </h2>
              <p className="mt-4 text-base text-muted-foreground sm:text-lg xl:text-xl">
                {slide.text}
              </p>
              {slide.bullets && (
                <ul className="mt-6 space-y-2.5">
                  {slide.bullets.map((b, i) => (
                    <motion.li
                      key={b}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.25 + i * 0.12 }}
                      className="flex items-start gap-2.5 text-base sm:text-lg"
                    >
                      <CheckCheck className="mt-1 size-5 shrink-0 text-primary" />
                      {b}
                    </motion.li>
                  ))}
                </ul>
              )}
              <AnimatePresence>
                {showTip && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="mt-6 flex gap-3 rounded-xl border border-glow/30 bg-glow/10 p-4 text-sm">
                      <Lightbulb className="mt-0.5 size-4 shrink-0 text-glow" />
                      <p>{slide.tip}</p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <div className="min-w-0">{slide.visual(ctx)}</div>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Rodapé: voltar / avançar */}
      <div className="relative z-10 flex items-center gap-3 border-t bg-background/80 px-4 py-3 backdrop-blur sm:px-8">
        <Button variant="outline" onClick={() => go(-1)} disabled={index === 0}>
          <ArrowLeft /> Voltar
        </Button>
        <span className="mx-auto text-sm text-muted-foreground tabular-nums">
          {index + 1} de {slides.length}
        </span>
        {index === last ? (
          <Button onClick={onClose}>
            Encerrar <X />
          </Button>
        ) : (
          <Button onClick={() => go(1)}>
            Avançar <ArrowRight />
          </Button>
        )}
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------------------------------------
 * Telas de exemplo (todas com dados inventados)
 * -------------------------------------------------------------------------------------------- */

function Cover() {
  return (
    <div className="relative mx-auto grid aspect-square w-full max-w-md place-items-center">
      <motion.div
        aria-hidden
        className="absolute inset-6 rounded-full border border-primary/20"
        animate={{ rotate: 360 }}
        transition={{ duration: 40, repeat: Infinity, ease: "linear" }}
      />
      <motion.div
        aria-hidden
        className="absolute inset-20 rounded-full border border-dashed border-glow/40"
        animate={{ rotate: -360 }}
        transition={{ duration: 60, repeat: Infinity, ease: "linear" }}
      />
      <Pop className="relative grid place-items-center gap-4 text-center">
        <span className="grid size-28 place-items-center rounded-3xl bg-gradient-to-br from-primary/20 to-glow/20 ring-1 ring-primary/20">
          <LogoMark className="size-16" />
        </span>
        <span className="font-display text-4xl font-semibold tracking-tight">
          Lumenz<span className="text-primary">IA</span>
        </span>
      </Pop>
      {[
        { icon: MessageSquareText, label: "Responde", pos: "top-8 left-2" },
        { icon: CalendarCheck, label: "Agenda", pos: "top-16 right-0" },
        { icon: BellRing, label: "Lembra", pos: "bottom-16 left-0" },
        { icon: Star, label: "Fideliza", pos: "bottom-8 right-6" },
      ].map(({ icon: Icon, label, pos }, i) => (
        <Pop
          key={label}
          delay={0.3 + i * 0.15}
          className={cn(
            "absolute flex items-center gap-2 rounded-full border bg-card px-3 py-1.5 text-sm font-medium shadow-lg",
            pos,
          )}
        >
          <Icon className="size-4 text-primary" /> {label}
        </Pop>
      ))}
    </div>
  );
}

function ProblemCards() {
  const items = [
    {
      icon: Clock,
      time: "22:47",
      title: "Mensagem fora do horário",
      text: "A paciente pergunta o valor à noite. Ninguém responde, e de manhã ela já marcou em outro lugar.",
    },
    {
      icon: MessageSquareText,
      time: "Sábado",
      title: "Pico de mensagens",
      text: "A recepção está atendendo quem chegou e o WhatsApp acumula conversas sem resposta.",
    },
    {
      icon: CalendarClock,
      time: "Quinta, 15h",
      title: "Horário vazio",
      text: "A paciente esqueceu da consulta. O horário fica parado e ninguém remarca.",
    },
  ];
  return (
    <div className="grid gap-4">
      {items.map(({ icon: Icon, time, title, text }, i) => (
        <Pop
          key={title}
          delay={0.15 + i * 0.18}
          className="flex gap-4 rounded-2xl border bg-card p-5 shadow-sm"
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400">
            <Icon className="size-5" />
          </span>
          <div>
            <p className="text-xs font-medium text-muted-foreground">{time}</p>
            <p className="font-semibold">{title}</p>
            <p className="mt-1 text-sm text-muted-foreground">{text}</p>
          </div>
        </Pop>
      ))}
    </div>
  );
}

const DAYS = ["Seg", "Ter", "Qua", "Qui", "Sex"];
const HOURS = [9, 10, 11, 14, 15, 16];
// Horários já ocupados na agenda de exemplo: [dia, hora].
const BUSY: [number, number][] = [
  [0, 9],
  [0, 14],
  [1, 10],
  [1, 11],
  [2, 9],
  [2, 15],
  [3, 10],
  [3, 16],
  [4, 9],
  [4, 11],
  [4, 14],
];

function AgendaMock() {
  return (
    <Frame title="Agenda da clínica · Google Agenda">
      <div className="grid grid-cols-[2.5rem_repeat(5,minmax(0,1fr))] gap-1.5 text-xs">
        <span />
        {DAYS.map((d) => (
          <span
            key={d}
            className="pb-1 text-center font-medium text-muted-foreground"
          >
            {d}
          </span>
        ))}
        {HOURS.map((h) => (
          <Row key={h} hour={h} />
        ))}
      </div>
      <Pop
        delay={1.4}
        className="mt-4 flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/10 p-3 text-sm"
      >
        <CalendarCheck className="size-5 shrink-0 text-primary" />
        <span>
          <strong>Mariana S.</strong> marcou{" "}
          <strong>avaliação de preenchimento labial</strong> para quinta, 15h. A
          equipe recebeu o aviso.
        </span>
      </Pop>
    </Frame>
  );
}

function Row({ hour }: { hour: number }) {
  return (
    <>
      <span className="pt-2 text-right text-muted-foreground tabular-nums">
        {hour}h
      </span>
      {DAYS.map((_, d) => {
        const busy = BUSY.some(([bd, bh]) => bd === d && bh === hour);
        const booked = d === 3 && hour === 15;
        return (
          <div
            key={d}
            className="relative h-9 rounded-md border border-dashed border-border/70 sm:h-10"
          >
            {busy && (
              <div className="absolute inset-0.5 rounded bg-muted px-1.5 py-1 text-[10px] text-muted-foreground">
                Ocupado
              </div>
            )}
            {booked && (
              <motion.div
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.9, type: "spring", stiffness: 260 }}
                className="absolute inset-0.5 rounded bg-primary px-1.5 py-1 text-[10px] leading-tight font-medium text-primary-foreground shadow-lg shadow-primary/30"
              >
                Mariana · Avaliação
              </motion.div>
            )}
          </div>
        );
      })}
    </>
  );
}

type Bubble = { from: "ia" | "paciente"; text: string; time: string };

function WhatsAppMock({
  clinic,
  messages,
  children,
}: {
  clinic: string;
  messages: Bubble[];
  children?: React.ReactNode;
}) {
  const name = clinic || "Clínica Aurora";
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      className="mx-auto w-full max-w-md overflow-hidden rounded-2xl border shadow-2xl shadow-primary/10"
    >
      <div className="flex items-center gap-3 bg-[#075e54] px-4 py-3 text-white dark:bg-[#202c33]">
        <div className="grid size-9 place-items-center rounded-full bg-white/20 text-sm font-semibold">
          {name.charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0 leading-tight">
          <p className="truncate text-sm font-semibold">{name}</p>
          <p className="text-xs text-white/75">
            WhatsApp · resposta automática
          </p>
        </div>
      </div>
      <div className="flex flex-col gap-2 bg-[#efeae2] px-3 py-4 dark:bg-[#0b141a]">
        {messages.map((m, i) => (
          <Pop
            key={i}
            delay={0.3 + i * 0.7}
            className={cn(
              "max-w-[85%] rounded-lg px-3 py-2 text-[13px] text-neutral-800 shadow-sm dark:text-neutral-100",
              m.from === "ia"
                ? "self-start rounded-tl-none bg-white dark:bg-[#202c33]"
                : "self-end rounded-tr-none bg-[#d9fdd3] dark:bg-[#005c4b]",
            )}
          >
            <p>{m.text}</p>
            <span className="mt-1 block text-right text-[10px] text-neutral-500 dark:text-neutral-400">
              {m.time}
            </span>
          </Pop>
        ))}
      </div>
      {children}
    </motion.div>
  );
}

function ReminderMock({ clinic }: { clinic: string }) {
  return (
    <div className="grid gap-4">
      <WhatsAppMock
        clinic={clinic}
        messages={[
          {
            from: "ia",
            text: `Oi, Mariana! Passando para lembrar da sua avaliação amanhã, quinta, às 15h${clinic ? ` na ${clinic}` : ""}. Está confirmada?`,
            time: "15:00",
          },
          { from: "paciente", text: "Confirmadíssima! 😊", time: "15:04" },
          {
            from: "ia",
            text: "Perfeito, até amanhã! Se precisar remarcar, é só me chamar aqui.",
            time: "15:04",
          },
        ]}
      />
      <Pop
        delay={2.6}
        className="mx-auto flex w-full max-w-md flex-wrap items-center gap-2 rounded-xl border bg-card p-3 text-sm shadow-sm"
      >
        <UserCheck className="size-4 text-primary" />
        <span className="mr-auto">
          <strong>Quinta, 15h</strong> · Mariana S.
        </span>
        <span className="rounded-md bg-emerald-500/15 px-2 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          Veio
        </span>
        <span className="rounded-md border px-2 py-1 text-xs">Faltou</span>
        <span className="rounded-md border px-2 py-1 text-xs">Remarcar</span>
      </Pop>
    </div>
  );
}

const CHANNEL_STYLE = {
  WhatsApp: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  Instagram: "bg-pink-500/15 text-pink-700 dark:text-pink-400",
};

function InboxMock() {
  const rows: {
    name: string;
    channel: keyof typeof CHANNEL_STYLE;
    last: string;
    status: string;
    team?: boolean;
  }[] = [
    {
      name: "Carla M.",
      channel: "WhatsApp",
      last: "Posso falar com uma atendente?",
      status: "Com a equipe",
      team: true,
    },
    {
      name: "Juliana R.",
      channel: "Instagram",
      last: "Quanto tempo dura o botox?",
      status: "Assistente respondendo",
    },
    {
      name: "Patrícia L.",
      channel: "WhatsApp",
      last: "Fechado, sexta às 10h então!",
      status: "Agendou",
    },
    {
      name: "Fernanda A.",
      channel: "WhatsApp",
      last: "Vocês aceitam cartão?",
      status: "Assistente respondendo",
    },
  ];
  return (
    <div className="relative">
      <Frame title="Painel · Conversas">
        <ul className="divide-y">
          {rows.map((r, i) => (
            <Pop
              key={r.name}
              delay={0.2 + i * 0.12}
              className={cn(
                "flex items-center gap-3 py-3",
                r.team && "-mx-2 rounded-lg bg-glow/10 px-2",
              )}
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                {r.name.charAt(0)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-sm font-medium">{r.name}</span>
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 text-[10px] font-medium",
                      CHANNEL_STYLE[r.channel],
                    )}
                  >
                    {r.channel}
                  </span>
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {r.last}
                </span>
              </span>
              {r.team ? (
                <span className="shrink-0 rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground">
                  Assumir
                </span>
              ) : (
                <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">
                  {r.status}
                </span>
              )}
            </Pop>
          ))}
        </ul>
      </Frame>
      <Pop
        delay={1.3}
        className="absolute -top-4 right-2 flex max-w-[18rem] items-start gap-3 rounded-xl border bg-card p-3 text-sm shadow-xl sm:-right-4"
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
          <Headset className="size-4" />
        </span>
        <span>
          <strong className="block">Carla pediu uma atendente</strong>
          <span className="text-xs text-muted-foreground">
            Aviso no celular da equipe · agora
          </span>
        </span>
      </Pop>
    </div>
  );
}

const STAGES = [
  { name: "Novo contato", color: "bg-sky-500" },
  { name: "Em conversa", color: "bg-violet-500" },
  { name: "Interessado", color: "bg-amber-500" },
  { name: "Agendado", color: "bg-emerald-500" },
  { name: "Compareceu", color: "bg-teal-500" },
];

const FUNNEL_START: Record<string, number> = {
  "Bruna T.": 0,
  "Rafaela P.": 0,
  "Carla M.": 1,
  "Juliana R.": 1,
  "Fernanda A.": 2,
  "Patrícia L.": 3,
  "Mariana S.": 3,
  "Luciana B.": 4,
};

// A cada passo, uma pessoa avança uma etapa (como a LumenzIA faz sozinha).
const FUNNEL_MOVES = ["Juliana R.", "Fernanda A.", "Mariana S.", "Bruna T."];

function FunnelMock() {
  const reduceMotion = useReducedMotion();
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (reduceMotion) return;
    const t = window.setInterval(
      () => setStep((s) => (s + 1) % (FUNNEL_MOVES.length + 1)),
      1800,
    );
    return () => window.clearInterval(t);
  }, [reduceMotion]);

  const stageOf = (name: string) =>
    FUNNEL_START[name] +
    FUNNEL_MOVES.slice(0, step).filter((n) => n === name).length;

  return (
    <Frame title="Painel · Funil">
      <div className="grid grid-cols-5 gap-2">
        {STAGES.map((stage, si) => (
          <div
            key={stage.name}
            className="min-w-0 rounded-lg bg-muted/50 p-1.5"
          >
            <p className="mb-1.5 flex items-center gap-1.5 px-0.5 text-[10px] font-medium sm:text-xs">
              <span
                className={cn("size-2 shrink-0 rounded-full", stage.color)}
              />
              <span className="truncate">{stage.name}</span>
            </p>
            <div className="flex min-h-44 flex-col gap-1.5">
              {Object.keys(FUNNEL_START)
                .filter((n) => stageOf(n) === si)
                .map((n) => (
                  <motion.div
                    key={n}
                    layoutId={`funil-${n}`}
                    transition={{ type: "spring", stiffness: 260, damping: 28 }}
                    className="rounded-md border bg-card px-1.5 py-1.5 text-[10px] shadow-sm sm:text-xs"
                  >
                    <span className="block truncate font-medium">{n}</span>
                    <span className="block truncate text-muted-foreground">
                      {n === "Juliana R." || n === "Carla M."
                        ? "Botox"
                        : n === "Mariana S."
                          ? "Labial"
                          : "Peeling"}
                    </span>
                  </motion.div>
                ))}
            </div>
          </div>
        ))}
      </div>
    </Frame>
  );
}

function FollowUpMock({ clinic }: { clinic: string }) {
  return (
    <div className="grid gap-4">
      <WhatsAppMock
        clinic={clinic}
        messages={[
          {
            from: "ia",
            text: "Oi, Juliana! Você comentou que queria ver o botox depois do dia 10. Ainda tenho horários nesta semana, quer que eu reserve um para você?",
            time: "10:00",
          },
          {
            from: "paciente",
            text: "Quero sim! Sexta de manhã dá?",
            time: "10:12",
          },
          {
            from: "ia",
            text: "Dá sim! Sexta às 9h30 está livre. Posso marcar?",
            time: "10:12",
          },
        ]}
      />
      <Pop
        delay={2.4}
        className="mx-auto flex w-full max-w-md items-center gap-3 rounded-xl border bg-card p-3 text-sm shadow-sm"
      >
        <Repeat className="size-4 shrink-0 text-primary" />
        <span>
          <strong>Oportunidades:</strong> 6 pessoas interessadas que ainda não
          agendaram.
        </span>
      </Pop>
    </div>
  );
}

function AfterCareMock({ clinic }: { clinic: string }) {
  return (
    <div className="grid gap-4">
      <WhatsAppMock
        clinic={clinic}
        messages={[
          {
            from: "ia",
            text: "Oi, Patrícia! Como você se sentiu depois do atendimento de hoje? De 1 a 5, que nota você dá?",
            time: "18:00",
          },
          { from: "paciente", text: "5! Amei o resultado 😍", time: "18:21" },
          {
            from: "ia",
            text: "Que alegria! Se puder contar como foi no Google, ajuda muito outras pessoas a nos conhecer.",
            time: "18:21",
          },
        ]}
      >
        <Pop
          delay={2.3}
          className="flex items-center gap-2 border-t bg-card px-4 py-3 text-sm"
        >
          <span className="flex text-amber-500">
            {[0, 1, 2, 3, 4].map((i) => (
              <Star key={i} className="size-4 fill-current" />
            ))}
          </span>
          <span className="text-muted-foreground">Avaliar no Google</span>
        </Pop>
      </WhatsAppMock>
      <Pop
        delay={2.8}
        className="mx-auto flex w-full max-w-md items-center gap-3 rounded-xl border bg-card p-3 text-sm shadow-sm"
      >
        <Sparkles className="size-4 shrink-0 text-glow" />
        <span>
          <strong>Aniversário:</strong> mensagem automática às 9h do dia.
        </span>
      </Pop>
    </div>
  );
}

function ResultsMock() {
  const bars = [38, 52, 45, 61, 57, 30, 22];
  const reasons = [
    { label: "Valores", pct: 34 },
    { label: "Agendar avaliação", pct: 29 },
    { label: "Dúvidas sobre procedimento", pct: 21 },
    { label: "Remarcar", pct: 9 },
  ];
  return (
    <Frame title="Painel · Relatórios (números ilustrativos)">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {[
          { label: "Conversas atendidas", value: "128" },
          { label: "Viraram agendamento", value: "41" },
          { label: "Fora do horário", value: "46%" },
        ].map((s, i) => (
          <Pop
            key={s.label}
            delay={0.15 + i * 0.12}
            className="rounded-xl border bg-background/60 p-3"
          >
            <p className="text-[11px] text-muted-foreground sm:text-xs">
              {s.label}
            </p>
            <p className="mt-1 font-display text-2xl font-semibold tabular-nums sm:text-3xl">
              {s.value}
            </p>
          </Pop>
        ))}
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <ChartColumn className="size-3.5" /> Conversas por dia
          </p>
          <div className="flex h-28 items-end gap-1.5">
            {bars.map((v, i) => (
              <motion.div
                key={i}
                initial={{ height: 0 }}
                animate={{ height: `${(v / 61) * 100}%` }}
                transition={{ delay: 0.4 + i * 0.07, duration: 0.5 }}
                className="flex-1 rounded-t bg-primary/80"
              />
            ))}
          </div>
          <div className="mt-1 flex gap-1.5 text-center text-[10px] text-muted-foreground">
            {["S", "T", "Q", "Q", "S", "S", "D"].map((d, i) => (
              <span key={i} className="flex-1">
                {d}
              </span>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-xs font-medium text-muted-foreground">
            Por que procuraram a clínica
          </p>
          <ul className="space-y-2">
            {reasons.map((r, i) => (
              <li key={r.label} className="text-xs">
                <span className="flex justify-between">
                  <span>{r.label}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {r.pct}%
                  </span>
                </span>
                <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-muted">
                  <motion.span
                    className="block h-full rounded-full bg-glow"
                    initial={{ width: 0 }}
                    animate={{ width: `${r.pct * 2.5}%` }}
                    transition={{ delay: 0.6 + i * 0.1, duration: 0.5 }}
                  />
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Frame>
  );
}

function TeachMock() {
  const items = [
    {
      icon: Sparkles,
      title: "Procedimentos e valores",
      text: "O que a clínica faz, quanto custa e quanto dura.",
    },
    {
      icon: MessageSquareText,
      title: "Perguntas frequentes",
      text: "Estacionamento, formas de pagamento, cuidados.",
    },
    {
      icon: Camera,
      title: "Fotos e álbuns",
      text: "Antes e depois que a assistente envia na hora certa.",
    },
    {
      icon: UserCheck,
      title: "Profissionais e horários",
      text: "Quem atende o quê e em quais dias.",
    },
    {
      icon: Headset,
      title: "Jeito de falar",
      text: "Conversas antigas ensinam o tom da equipe.",
    },
    {
      icon: Play,
      title: "Testar assistente",
      text: "Converse com ela como paciente antes de ligar.",
    },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {items.map(({ icon: Icon, title, text }, i) => (
        <Pop
          key={title}
          delay={0.1 + i * 0.1}
          className="flex gap-3 rounded-2xl border bg-card p-4 shadow-sm"
        >
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <Icon className="size-5" />
          </span>
          <span>
            <span className="block font-semibold">{title}</span>
            <span className="mt-0.5 block text-sm text-muted-foreground">
              {text}
            </span>
          </span>
        </Pop>
      ))}
    </div>
  );
}

function NextSteps() {
  const steps = [
    {
      title: "Conectar o WhatsApp e o Instagram",
      text: "Pelo botão no painel, com o número que a clínica já usa.",
    },
    {
      title: "Conectar a agenda",
      text: "Google Agenda ou Clínica Experts.",
    },
    {
      title: "Contar sobre a clínica",
      text: "Procedimentos, valores e horários. O Preencher com IA adianta quase tudo.",
    },
    {
      title: "Testar e ligar a assistente",
      text: "A equipe acompanha as primeiras conversas pelo painel.",
    },
  ];
  return (
    <ol className="relative grid gap-4">
      <span
        aria-hidden
        className="absolute top-5 bottom-5 left-5 w-px bg-gradient-to-b from-primary/50 to-glow/50"
      />
      {steps.map((s, i) => (
        <Pop
          key={s.title}
          delay={0.15 + i * 0.18}
          className="relative flex gap-4 rounded-2xl border bg-card p-4 shadow-sm"
        >
          <span className="z-10 grid size-10 shrink-0 place-items-center rounded-full bg-primary font-semibold text-primary-foreground">
            {i + 1}
          </span>
          <span>
            <span className="block font-semibold">{s.title}</span>
            <span className="mt-0.5 block text-sm text-muted-foreground">
              {s.text}
            </span>
          </span>
        </Pop>
      ))}
    </ol>
  );
}
