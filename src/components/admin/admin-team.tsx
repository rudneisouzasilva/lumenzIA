"use client";

import { useState, useTransition } from "react";
import {
  Crown,
  Handshake,
  Loader2,
  Pencil,
  TicketPercent,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";

import { setSellerLimits } from "@/app/(admin)/admin/cupons/actions";
import {
  removeTeamMember,
  saveTeamMember,
  setTeamMemberName,
} from "@/app/(admin)/admin/equipe/actions";
import { FieldError } from "@/components/painel/form-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ADMIN_AREAS,
  SELLER_AREAS,
  areaLabel,
  type AdminArea,
} from "@/lib/admin/areas";
import { cn } from "@/lib/utils";

export type TeamMember = {
  id: string;
  name: string;
  email: string;
  areas: string[] | null;
  isOwner: boolean;
  isMe: boolean;
  pending: boolean;
  lastSignIn: string | null;
  /** Margem de desconto (só para quem tem a aba Vendas). */
  limits: {
    maxPercent: number;
    maxMonths: number;
    maxGrantDays: number;
    maxActiveCoupons: number;
  } | null;
};

const date = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(iso));

/** Caixinhas das abas, com a explicação de cada uma. */
function AreaPicker({
  value,
  onChange,
}: {
  value: AdminArea[];
  onChange: (next: AdminArea[]) => void;
}) {
  const toggle = (id: AdminArea) =>
    onChange(
      value.includes(id) ? value.filter((a) => a !== id) : [...value, id],
    );
  return (
    <fieldset className="grid gap-2 sm:grid-cols-2">
      <legend className="mb-2 flex w-full flex-wrap items-center justify-between gap-2 text-sm font-medium">
        Quais abas essa pessoa pode abrir
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => onChange([...SELLER_AREAS])}
        >
          <Handshake />
          Vendedor
        </Button>
      </legend>
      {ADMIN_AREAS.map((a) => {
        const checked = value.includes(a.id);
        return (
          <label
            key={a.id}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 text-sm transition-colors",
              checked ? "border-primary/40 bg-primary/5" : "hover:bg-accent/50",
            )}
          >
            <input
              type="checkbox"
              checked={checked}
              onChange={() => toggle(a.id)}
              className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]"
            />
            <span>
              <span className="font-medium">{a.label}</span>
              <span className="block text-xs text-muted-foreground">
                {a.hint}
              </span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

/** Dar acesso a alguém novo (ou a quem já tem conta de clínica). */
export function AddTeamMemberForm() {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [areas, setAreas] = useState<AdminArea[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await saveTeamMember({ email, name, areas });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(`Acesso liberado para ${email.trim()}.`);
      setEmail("");
      setName("");
      setAreas([]);
    });
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="team-email">E-mail</Label>
          <Input
            id="team-email"
            type="email"
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="pessoa@exemplo.com"
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="team-name">Nome (opcional)</Label>
          <Input
            id="team-name"
            value={name}
            maxLength={120}
            onChange={(e) => setName(e.target.value)}
            placeholder="Usado no convite, se a pessoa ainda não tem conta"
          />
        </div>
      </div>
      <AreaPicker value={areas} onChange={setAreas} />
      <FieldError message={error ?? undefined} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Se o e-mail ainda não tem conta na LumenzIA, a pessoa recebe um
          convite para criar a senha.
        </p>
        <Button
          type="submit"
          disabled={pending || !email.trim() || !areas.length}
        >
          {pending ? <Loader2 className="animate-spin" /> : <UserPlus />}
          Dar acesso
        </Button>
      </div>
    </form>
  );
}

/** Quem entra no admin hoje, com as abas de cada um. */
export function TeamList({ members }: { members: TeamMember[] }) {
  return (
    <ul className="divide-y">
      {members.map((m) => (
        <MemberRow key={m.id} member={m} />
      ))}
    </ul>
  );
}

function MemberRow({ member: m }: { member: TeamMember }) {
  const [editing, setEditing] = useState(false);
  const [areas, setAreas] = useState<AdminArea[]>(
    (m.areas ?? []) as AdminArea[],
  );
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState(m.name);

  const saveName = () =>
    startTransition(async () => {
      const result = await setTeamMemberName({ userId: m.id, name });
      if (!result.ok) return void toast.error(result.error);
      toast.success("Nome salvo.");
      setNaming(false);
    });

  const save = () =>
    startTransition(async () => {
      setError(null);
      const result = await saveTeamMember({ email: m.email, areas });
      if (!result.ok) return setError(result.error);
      toast.success("Abas atualizadas.");
      setEditing(false);
    });

  const remove = () =>
    startTransition(async () => {
      const result = await removeTeamMember(m.id);
      if (!result.ok) {
        toast.error(result.error);
        setConfirmRemove(false);
        return;
      }
      toast.success(`${m.email} não entra mais no admin.`);
    });

  return (
    <li className="grid gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 font-medium">
            {m.name || m.email}
            {m.isOwner && (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                <Crown className="size-3" />
                Dono principal
              </span>
            )}
            {m.isMe && !m.isOwner && (
              <span className="text-xs text-muted-foreground">(você)</span>
            )}
          </p>
          {m.name && (
            <p className="truncate text-sm text-muted-foreground">{m.email}</p>
          )}
          {naming ? (
            <form
              className="mt-2 flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                saveName();
              }}
            >
              <Label htmlFor={`name-${m.id}`} className="sr-only">
                Nome
              </Label>
              <Input
                id={`name-${m.id}`}
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={120}
                autoFocus
                className="h-8 w-56"
              />
              <Button size="sm" type="submit" disabled={pending}>
                {pending && <Loader2 className="animate-spin" />}
                Salvar
              </Button>
              <Button
                size="sm"
                type="button"
                variant="ghost"
                disabled={pending}
                onClick={() => {
                  setName(m.name);
                  setNaming(false);
                }}
              >
                Voltar
              </Button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setNaming(true)}
              className="mt-1 text-xs font-medium text-primary underline-offset-4 hover:underline"
            >
              {m.name ? "Mudar nome" : "Dar um nome"}
            </button>
          )}
          <p className="mt-1 text-xs text-muted-foreground">
            {m.pending
              ? "Convite enviado, ainda não entrou"
              : m.lastSignIn
                ? `Último acesso em ${date(m.lastSignIn)}`
                : null}
          </p>
        </div>
        {!m.isOwner && !editing && (
          <div className="flex gap-1">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setEditing(true)}
            >
              <Pencil />
              Mudar abas
            </Button>
            {confirmRemove ? (
              <>
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={pending}
                  onClick={remove}
                >
                  {pending && <Loader2 className="animate-spin" />}
                  Tirar acesso
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => setConfirmRemove(false)}
                >
                  Voltar
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setConfirmRemove(true)}
              >
                Remover
              </Button>
            )}
          </div>
        )}
      </div>

      {m.isOwner ? (
        <p className="text-sm text-muted-foreground">
          Vê todas as abas e é quem decide quem entra no admin.
        </p>
      ) : editing ? (
        <div className="grid gap-4 rounded-xl border p-4">
          <AreaPicker value={areas} onChange={setAreas} />
          <FieldError message={error ?? undefined} />
          <div className="flex justify-end gap-2">
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => {
                setAreas((m.areas ?? []) as AdminArea[]);
                setError(null);
                setEditing(false);
              }}
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              disabled={pending || !areas.length}
              onClick={save}
            >
              {pending && <Loader2 className="animate-spin" />}
              Salvar abas
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {(m.areas ?? []).map((a) => (
            <span
              key={a}
              className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium"
            >
              {areaLabel(a)}
            </span>
          ))}
        </div>
      )}
      {!m.isOwner && m.limits && (m.areas ?? []).includes("vendas") && (
        <MarginEditor userId={m.id} limits={m.limits} />
      )}
    </li>
  );
}

/** Margem do vendedor: até onde dá desconto ou dias sem pedir aprovação. */
function MarginEditor({
  userId,
  limits,
}: {
  userId: string;
  limits: NonNullable<TeamMember["limits"]>;
}) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({
    maxPercent: String(limits.maxPercent),
    maxMonths: String(limits.maxMonths),
    maxGrantDays: String(limits.maxGrantDays),
    maxActiveCoupons: String(limits.maxActiveCoupons),
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const summary = `Margem: até ${limits.maxPercent}% por ${limits.maxMonths} ${limits.maxMonths === 1 ? "mês" : "meses"}, ${limits.maxGrantDays} dias liberados, ${limits.maxActiveCoupons} cupons ativos.`;

  if (!open)
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <TicketPercent className="size-4 text-primary" />
        {summary}
        <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
          Mudar margem
        </Button>
      </div>
    );

  const fields: { key: keyof typeof v; label: string; max: number }[] = [
    { key: "maxPercent", label: "Desconto máximo (%)", max: 100 },
    { key: "maxMonths", label: "Por até quantos meses", max: 36 },
    { key: "maxGrantDays", label: "Dias grátis por vez", max: 365 },
    {
      key: "maxActiveCoupons",
      label: "Cupons ativos ao mesmo tempo",
      max: 100,
    },
  ];

  return (
    <div className="grid gap-4 rounded-xl border p-4">
      <p className="text-sm text-muted-foreground">
        Dentro da margem, o desconto ou cupom vale na hora. Acima dela, vira um
        pedido que você aprova em Cupons. Desconto “enquanto assinar” sempre
        pede aprovação.
      </p>
      <div className="grid gap-4 sm:grid-cols-4">
        {fields.map((f) => (
          <div key={f.key} className="grid gap-1.5">
            <Label htmlFor={`${f.key}-${userId}`}>{f.label}</Label>
            <Input
              id={`${f.key}-${userId}`}
              type="number"
              inputMode="numeric"
              min={0}
              max={f.max}
              value={v[f.key]}
              onChange={(e) => setV({ ...v, [f.key]: e.target.value })}
            />
          </div>
        ))}
      </div>
      <FieldError message={error ?? undefined} />
      <div className="flex justify-end gap-2">
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => setOpen(false)}
        >
          Cancelar
        </Button>
        <Button
          size="sm"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              setError(null);
              const r = await setSellerLimits({ userId, ...v });
              if (!r.ok) return setError(r.error);
              toast.success("Margem salva.");
              setOpen(false);
            })
          }
        >
          {pending && <Loader2 className="animate-spin" />}
          Salvar margem
        </Button>
      </div>
    </div>
  );
}
