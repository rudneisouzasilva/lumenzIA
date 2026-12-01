"use client";

import { useMemo, useState, useTransition } from "react";
import {
  AtSign,
  CalendarDays,
  CalendarClock,
  ChevronDown,
  Loader2,
  MessageCircle,
  Power,
  Save,
  Search,
  Smartphone,
  TicketPercent,
} from "lucide-react";
import { toast } from "sonner";

import { saveSalesFollowup } from "@/app/(admin)/admin/vendas/actions";
import { DiscountForm } from "@/components/admin/coupons";
import type { SellerLimits } from "@/lib/admin/coupons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  SALES_STAGES,
  daysUntil,
  isContactDue,
  ownerWhatsappLink,
  stageLabel,
  type SalesStage,
} from "@/lib/admin/sales";
import { formatPhone } from "@/lib/format";
import { cn } from "@/lib/utils";

export type SalesRow = {
  id: string;
  name: string;
  createdAt: string;
  ownerName: string | null;
  ownerEmail: string | null;
  ownerPhone: string | null;
  planName: string | null;
  periodEnd: string | null;
  stage: SalesStage;
  whatsapp: boolean;
  instagram: boolean;
  assistantOn: boolean;
  agendaConnected: boolean;
  agendaInUse: boolean;
  messagesUsed: number | null;
  messageQuota: number | null;
  lastMessageAt: string | null;
  lastPanelAccess: string | null;
  /** O que a clínica ainda não aproveita (usageGaps). */
  gaps: string[];
  assignedTo: string | null;
  nextContactOn: string | null;
  note: string;
  soldBy: string | null;
};

export type TeamOption = { id: string; name: string };

const STAGE_STYLES: Record<SalesStage, string> = {
  nao_assinou: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
  cortesia: "bg-primary/10 text-primary",
  recusado: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  cancelou: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  vencida: "bg-destructive/10 text-destructive",
  pagante: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
};

const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

const date = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(iso));

/** "2026-12-03" → "03/12/2026" sem passar por fuso. */
const day = (ymd: string) => ymd.split("-").reverse().join("/");

type Filter = "hoje" | "minhas" | "todas" | "pouco-uso" | SalesStage;

/** Lista da aba Vendas: filtros por situação, busca e o acompanhamento de cada clínica. */
export function SalesBoard({
  rows,
  team,
  me,
  limits,
}: {
  rows: SalesRow[];
  team: TeamOption[];
  me: string;
  limits: SellerLimits;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("todas");
  /** Linha aberta e o que está aberto nela (acompanhamento ou desconto). */
  const [open, setOpen] = useState<{
    id: string;
    panel: "acompanhar" | "desconto";
  } | null>(null);

  const filters = useMemo(() => {
    const list: {
      id: Filter;
      label: string;
      test: (r: SalesRow) => boolean;
    }[] = [
      { id: "todas", label: "Todas", test: () => true },
      {
        id: "hoje",
        label: "Contatos para hoje",
        test: (r) => isContactDue(r.nextContactOn),
      },
      {
        id: "minhas",
        label: "Comigo",
        test: (r) => r.assignedTo === me,
      },
      {
        id: "pouco-uso",
        label: "Pouco uso",
        test: (r) => r.gaps.length > 0,
      },
      ...SALES_STAGES.map((s) => ({
        id: s.id,
        label: s.label,
        test: (r: SalesRow) => r.stage === s.id,
      })),
    ];
    return list.map((f) => ({
      ...f,
      count: rows.filter((r) => f.test(r)).length,
    }));
  }, [rows, me]);

  const visible = useMemo(() => {
    const terms = normalize(query).split(/\s+/).filter(Boolean);
    const test = filters.find((f) => f.id === filter)!.test;
    return rows.filter((r) => {
      if (!test(r)) return false;
      const haystack = normalize(
        [r.name, r.ownerName, r.ownerEmail, r.ownerPhone, r.note]
          .filter(Boolean)
          .join(" "),
      );
      const digits = haystack.replace(/\D/g, "");
      return terms.every((t) => {
        const termDigits = t.replace(/\D/g, "");
        return (
          haystack.includes(t) ||
          (termDigits.length >= 4 && digits.includes(termDigits))
        );
      });
    });
  }, [rows, query, filter, filters]);

  const hint = SALES_STAGES.find((s) => s.id === filter)?.hint;
  const nameOf = (id: string | null) =>
    id ? (team.find((t) => t.id === id)?.name ?? "Alguém da equipe") : null;

  return (
    <section className="rounded-2xl border bg-card shadow-sm">
      <div className="flex flex-col gap-3 border-b p-4 sm:p-5">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por clínica, dona, e-mail, telefone ou anotação…"
            className="pl-9"
            aria-label="Buscar"
          />
        </div>
        <div
          className="flex flex-wrap gap-2"
          role="radiogroup"
          aria-label="Filtrar"
        >
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                "rounded-full border px-3 py-1 text-sm transition-colors",
                filter === f.id
                  ? "border-primary bg-primary/10 text-primary"
                  : "hover:bg-accent/50",
              )}
            >
              {f.label}
              <span className="ml-1.5 text-xs text-muted-foreground tabular-nums">
                {f.count}
              </span>
            </button>
          ))}
        </div>
        {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      </div>

      {visible.length === 0 ? (
        <p className="p-10 text-center text-sm text-muted-foreground">
          {rows.length === 0
            ? "Nenhuma clínica cadastrada ainda."
            : "Nenhuma clínica com esses filtros."}
        </p>
      ) : (
        <ul className="divide-y">
          {visible.map((r) => {
            const wa = ownerWhatsappLink(r.ownerPhone, r.ownerName, r.stage);
            const due = isContactDue(r.nextContactOn);
            const left =
              r.periodEnd && (r.stage === "cortesia" || r.stage === "cancelou")
                ? daysUntil(r.periodEnd)
                : null;
            const expanded = open?.id === r.id && open.panel === "acompanhar";
            const discountOpen = open?.id === r.id && open.panel === "desconto";
            // Desconto para quem paga com renovação ativa; dias grátis para quem ainda não paga.
            const discountKind =
              r.stage === "pagante"
                ? "desconto"
                : r.stage === "nao_assinou" ||
                    r.stage === "cortesia" ||
                    r.stage === "vencida"
                  ? "dias"
                  : null;
            return (
              <li key={r.id} className="p-4 sm:px-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{r.name}</span>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-xs font-medium",
                          STAGE_STYLES[r.stage],
                        )}
                      >
                        {stageLabel(r.stage)}
                      </span>
                      {left !== null && (
                        <span className="text-xs text-muted-foreground">
                          {left <= 0
                            ? "acaba hoje"
                            : `acaba em ${left} ${left === 1 ? "dia" : "dias"}`}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {r.ownerName || "Sem nome"}
                      {r.ownerPhone && ` · ${formatPhone(r.ownerPhone)}`}
                      {r.ownerEmail && ` · ${r.ownerEmail}`}
                    </p>
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span>Cadastro em {date(r.createdAt)}</span>
                      {r.planName && <span>Plano {r.planName}</span>}
                      <Usage
                        on={r.whatsapp}
                        icon={Smartphone}
                        label="WhatsApp"
                      />
                      <Usage on={r.instagram} icon={AtSign} label="Instagram" />
                      <Usage
                        on={r.assistantOn}
                        icon={Power}
                        label="Assistente"
                      />
                      <Usage
                        on={r.agendaInUse}
                        icon={CalendarDays}
                        label="Agenda"
                      />
                    </p>
                    {r.stage !== "nao_assinou" && (
                      <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        {r.messageQuota ? (
                          <span className="tabular-nums">
                            Plano usado: {r.messagesUsed ?? 0} de{" "}
                            {r.messageQuota}
                          </span>
                        ) : null}
                        <span>
                          Última conversa:{" "}
                          {r.lastMessageAt ? date(r.lastMessageAt) : "nenhuma"}
                        </span>
                        <span>
                          Painel:{" "}
                          {r.lastPanelAccess
                            ? `último acesso ${date(r.lastPanelAccess)}`
                            : "nunca entrou"}
                        </span>
                      </p>
                    )}
                    {r.gaps.length > 0 && (
                      <ul className="flex flex-wrap gap-1.5">
                        {r.gaps.map((g) => (
                          <li
                            key={g}
                            className="rounded-full bg-amber-500/10 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-300"
                          >
                            {g}
                          </li>
                        ))}
                      </ul>
                    )}
                    {(r.assignedTo || r.nextContactOn || r.soldBy) && (
                      <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
                        {r.assignedTo && (
                          <span>Com {nameOf(r.assignedTo)}</span>
                        )}
                        {r.nextContactOn && (
                          <span
                            className={cn(
                              "inline-flex items-center gap-1",
                              due &&
                                "font-medium text-amber-700 dark:text-amber-300",
                            )}
                          >
                            <CalendarClock className="size-3.5" />
                            Próximo contato {day(r.nextContactOn)}
                          </span>
                        )}
                        {r.soldBy && (
                          <span className="text-emerald-700 dark:text-emerald-400">
                            Vendido por {nameOf(r.soldBy)}
                          </span>
                        )}
                      </p>
                    )}
                    {r.note && !expanded && (
                      <p className="line-clamp-2 max-w-prose text-sm">
                        {r.note}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    {wa && (
                      <Button asChild size="sm" variant="outline">
                        <a href={wa} target="_blank" rel="noopener">
                          <MessageCircle />
                          Chamar no WhatsApp
                        </a>
                      </Button>
                    )}
                    {discountKind && (
                      <Button
                        size="sm"
                        variant={discountOpen ? "secondary" : "ghost"}
                        onClick={() =>
                          setOpen(
                            discountOpen
                              ? null
                              : { id: r.id, panel: "desconto" },
                          )
                        }
                        aria-expanded={discountOpen}
                      >
                        <TicketPercent />
                        {discountKind === "desconto"
                          ? "Desconto"
                          : "Liberar dias"}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant={expanded ? "secondary" : "ghost"}
                      onClick={() =>
                        setOpen(
                          expanded ? null : { id: r.id, panel: "acompanhar" },
                        )
                      }
                      aria-expanded={expanded}
                    >
                      Acompanhar
                      <ChevronDown
                        className={cn(
                          "transition-transform",
                          expanded && "rotate-180",
                        )}
                      />
                    </Button>
                  </div>
                </div>
                {expanded && (
                  <FollowupForm
                    row={r}
                    team={team}
                    onSaved={() => setOpen(null)}
                  />
                )}
                {discountOpen && discountKind && (
                  <DiscountForm
                    clinicId={r.id}
                    paying={discountKind === "desconto"}
                    limits={limits}
                    onDone={() => setOpen(null)}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Usage({
  on,
  icon: Icon,
  label,
}: {
  on: boolean;
  icon: typeof Smartphone;
  label: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1",
        on ? "text-emerald-700 dark:text-emerald-400" : "opacity-60",
      )}
    >
      <Icon className="size-3.5" />
      {label} {on ? "ligado" : "não ligado"}
    </span>
  );
}

const selectClass =
  "h-9 w-full rounded-md border bg-background px-3 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

function FollowupForm({
  row,
  team,
  onSaved,
}: {
  row: SalesRow;
  team: TeamOption[];
  onSaved: () => void;
}) {
  const [assignedTo, setAssignedTo] = useState(row.assignedTo ?? "");
  const [nextContactOn, setNextContactOn] = useState(row.nextContactOn ?? "");
  const [note, setNote] = useState(row.note);
  const [soldBy, setSoldBy] = useState(row.soldBy ?? "");
  const [pending, startTransition] = useTransition();
  const id = (field: string) => `${field}-${row.id}`;

  return (
    <form
      className="mt-4 grid gap-4 rounded-xl border bg-muted/30 p-4 sm:grid-cols-3"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const result = await saveSalesFollowup({
            clinicId: row.id,
            assignedTo: assignedTo || null,
            nextContactOn: nextContactOn || null,
            note,
            soldBy: soldBy || null,
          });
          if (!result.ok) toast.error(result.error);
          else {
            toast.success("Acompanhamento salvo.");
            onSaved();
          }
        });
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor={id("resp")}>Quem cuida</Label>
        <select
          id={id("resp")}
          value={assignedTo}
          onChange={(e) => setAssignedTo(e.target.value)}
          className={selectClass}
        >
          <option value="">Ninguém ainda</option>
          {team.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={id("data")}>Próximo contato</Label>
        <Input
          id={id("data")}
          type="date"
          value={nextContactOn}
          onChange={(e) => setNextContactOn(e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={id("venda")}>Vendido por</Label>
        <select
          id={id("venda")}
          value={soldBy}
          onChange={(e) => setSoldBy(e.target.value)}
          className={selectClass}
        >
          <option value="">Ainda não vendido</option>
          {team.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5 sm:col-span-3">
        <Label htmlFor={id("nota")}>Anotação</Label>
        <Textarea
          id={id("nota")}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={2000}
          rows={3}
          placeholder="O que conversaram, objeções, o que foi prometido…"
        />
      </div>
      <div className="flex justify-end sm:col-span-3">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : <Save />}
          Salvar
        </Button>
      </div>
    </form>
  );
}
