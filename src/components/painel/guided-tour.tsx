"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, X } from "lucide-react";

import { Button } from "@/components/ui/button";

/**
 * Passeio guiado na primeira entrada no painel: destaca cada grupo do menu e explica em poucas
 * linhas o que tem ali. Aparece uma vez por navegador (fica marcado no localStorage) e pode ser
 * refeito em Minha conta ("Ver o passeio de novo", que abre /painel?passeio=1).
 */

const DONE_KEY = "lumenzia:passeio-visto";

type Step = {
  /** O elemento destacado ([data-tour="..."]). Sem alvo, o cartão aparece no meio da tela. */
  target?: string;
  title: string;
  text: string;
};

const STEPS: Step[] = [
  {
    title: "Boas-vindas à LumenzIA!",
    text: "Vamos dar uma volta rápida pelo painel para você saber onde fica cada coisa. Leva menos de um minuto.",
  },
  {
    target: "passo-a-passo",
    title: "Comece por aqui",
    text: "Este quadro mostra o que falta configurar. Cada item leva direto para a tela certa e some quando tudo estiver pronto.",
  },
  {
    target: "dia-a-dia",
    title: "Dia a dia",
    text: "Início resume o dia. Em Conversas você acompanha tudo o que a assistente responde, assume uma conversa e devolve para a IA. No Funil, cada paciente aparece na etapa em que está.",
  },
  {
    target: "resultados",
    title: "Resultados",
    text: "Números do atendimento, a análise mensal feita pela IA e os motivos que levam as pessoas a chamar a clínica.",
  },
  {
    target: "assistente",
    title: "Assistente",
    text: "Aqui você ensina a IA: personalidade, perguntas frequentes, fotos e o que perguntar ao paciente. Em Testar assistente você conversa com ela como se fosse paciente.",
  },
  {
    target: "clinica",
    title: "Clínica",
    text: "Procedimentos, profissionais e horários de atendimento.",
  },
  {
    target: "automacoes",
    title: "Automações",
    text: "O que a LumenzIA manda sozinha: lembretes de consulta, avisos para a equipe, retomadas de quem não agendou e as mensagens prontas do WhatsApp.",
  },
  {
    target: "conexoes",
    title: "Conexões",
    text: "Conecte o WhatsApp, o Instagram e a agenda (Google Agenda ou Clínica Experts). Sem um canal e uma agenda, a assistente não atende nem marca horários.",
  },
  {
    target: "conta",
    title: "Sua conta",
    text: "Seus dados, o painel no celular com avisos, a equipe (cada pessoa vê só o que você liberar) e a assinatura.",
  },
  {
    target: "busca",
    title: "Busca rápida",
    text: "Procure qualquer tela ou paciente por aqui, ou aperte Ctrl K de qualquer lugar.",
  },
  {
    title: "Pronto!",
    text: "Se quiser ver este passeio de novo, ele fica em Minha conta. Bom trabalho!",
  },
];

/** O elemento visível com este data-tour (o menu do celular e o do computador têm o mesmo). */
function findTarget(target: string | undefined) {
  if (!target) return null;
  for (const el of document.querySelectorAll<HTMLElement>(
    `[data-tour="${target}"]`,
  )) {
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) return el;
  }
  return null;
}

function readDone() {
  try {
    return localStorage.getItem(DONE_KEY) === "1";
  } catch {
    return true; // sem localStorage (modo privado restrito): não insiste no passeio
  }
}

function writeDone() {
  try {
    localStorage.setItem(DONE_KEY, "1");
  } catch {}
}

export function GuidedTour() {
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const forced = params.get("passeio") === "1";
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);

  // Começa no Início, na primeira entrada (ou quando pedido em Minha conta).
  useEffect(() => {
    if (pathname !== "/painel") return;
    if (!forced && readDone()) return;
    const timer = window.setTimeout(() => {
      // Só os passos com alvo na tela (a equipe vê só as áreas liberadas).
      setSteps(STEPS.filter((s) => !s.target || findTarget(s.target)));
      setIndex(0);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [pathname, forced]);

  const step = steps?.[index];

  const measure = useCallback(() => {
    const el = findTarget(step?.target);
    setRect(el ? el.getBoundingClientRect() : null);
  }, [step]);

  useEffect(() => {
    if (!step) return;
    findTarget(step.target)?.scrollIntoView({ block: "nearest" });
    const frame = window.requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [step, measure]);

  const close = useCallback(() => {
    writeDone();
    setSteps(null);
    if (forced) router.replace("/painel");
  }, [forced, router]);

  useEffect(() => {
    if (!steps) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight")
        setIndex((i) => Math.min(i + 1, steps.length - 1));
      if (e.key === "ArrowLeft") setIndex((i) => Math.max(i - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [steps, close]);

  if (!steps || !step) return null;
  const last = index === steps.length - 1;

  // O cartão fica ao lado do item destacado (à direita do menu; abaixo da busca) ou no meio.
  const card = 340;
  let position: React.CSSProperties = {
    top: "50%",
    left: "50%",
    transform: "translate(-50%, -50%)",
  };
  if (rect && typeof window !== "undefined") {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (rect.right + 16 + card <= vw) {
      position = {
        left: rect.right + 16,
        top: Math.min(Math.max(rect.top, 16), vh - 260),
      };
    } else {
      position = {
        left: Math.min(Math.max(rect.right - card, 16), vw - card - 16),
        top: Math.min(rect.bottom + 12, vh - 260),
      };
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tour-title"
    >
      {rect ? (
        <div
          aria-hidden
          className="pointer-events-none fixed rounded-xl ring-2 ring-primary transition-all duration-300"
          style={{
            top: rect.top - 6,
            left: rect.left - 6,
            width: rect.width + 12,
            height: rect.height + 12,
            boxShadow: "0 0 0 9999px rgb(15 10 30 / 0.55)",
          }}
        />
      ) : (
        <div aria-hidden className="fixed inset-0 bg-[rgb(15_10_30/0.55)]" />
      )}
      <div
        className="fixed w-[min(340px,calc(100vw-2rem))] rounded-2xl border bg-card p-5 shadow-xl"
        style={position}
      >
        <div className="flex items-start justify-between gap-3">
          <p className="text-xs font-medium text-muted-foreground">
            {index + 1} de {steps.length}
          </p>
          <button
            type="button"
            onClick={close}
            aria-label="Fechar o passeio"
            className="-mt-1 -mr-1 rounded p-1 text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>
        <h2 id="tour-title" className="mt-1 font-display text-lg font-semibold">
          {step.title}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">{step.text}</p>
        <div className="mt-5 flex items-center justify-between gap-2">
          {index > 0 ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIndex(index - 1)}
            >
              <ArrowLeft />
              Voltar
            </Button>
          ) : (
            <Button variant="ghost" size="sm" onClick={close}>
              Pular
            </Button>
          )}
          <Button
            size="sm"
            autoFocus
            onClick={() => (last ? close() : setIndex(index + 1))}
          >
            {last ? "Começar a usar" : "Próximo"}
            {!last && <ArrowRight />}
          </Button>
        </div>
      </div>
    </div>
  );
}
