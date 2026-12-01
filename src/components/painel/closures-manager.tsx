"use client";

import { useState, useTransition } from "react";
import { CalendarOff, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";

import { addClosure, removeClosure } from "@/app/(painel)/painel/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export type ClosureItem = {
  id: string;
  starts_on: string;
  ends_on: string;
  note: string;
};

const br = (day: string) => day.split("-").reverse().join("/");

/** Hoje em Brasília ("AAAA-MM-DD"). */
function today() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date());
}

/** Dias e períodos em que a clínica fecha: a assistente não oferece nem marca horário neles. */
export function ClosuresManager({ items }: { items: ClosureItem[] }) {
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const now = today();

  const add = () =>
    startTransition(async () => {
      const result = await addClosure({ start, end, note });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setStart("");
      setEnd("");
      setNote("");
      toast.success("Dia fechado cadastrado.");
    });

  const remove = (id: string) =>
    startTransition(async () => {
      const result = await removeClosure(id);
      if (!result.ok) toast.error(result.error);
    });

  return (
    <div className="grid gap-5">
      <p className="rounded-lg bg-glow/10 p-3 text-sm">
        <strong>Importante:</strong> as datas valem só para o ano cadastrado.
        Recesso de fim de ano, férias coletivas e feriados da cidade precisam
        ser cadastrados de novo a cada ano, ou atualizados sempre que mudarem.
        Se já houver agendamentos nesses dias, o aviso aparece no topo desta
        tela e no Início para a equipe remarcar.
      </p>

      {items.length > 0 && (
        <ul className="divide-y rounded-xl border">
          {items.map((c) => {
            const past = c.ends_on < now;
            return (
              <li
                key={c.id}
                className={cn(
                  "flex items-center justify-between gap-3 px-4 py-3 text-sm",
                  past && "text-muted-foreground",
                )}
              >
                <span className="flex items-start gap-2">
                  <CalendarOff className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>
                    <span className="font-medium">
                      {c.starts_on === c.ends_on
                        ? br(c.starts_on)
                        : `${br(c.starts_on)} a ${br(c.ends_on)}`}
                    </span>
                    {c.note && ` · ${c.note}`}
                    {past && (
                      <span className="ml-2 rounded bg-destructive/10 px-1.5 py-0.5 text-xs text-destructive">
                        já passou: atualize para o próximo ano ou remova
                      </span>
                    )}
                  </span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Remover este dia fechado"
                  disabled={pending}
                  onClick={() => remove(c.id)}
                >
                  <X />
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="grid gap-4 sm:grid-cols-[1fr_1fr_2fr_auto] sm:items-end">
        <div className="grid gap-2">
          <Label htmlFor="closureStart">Primeiro dia fechado</Label>
          <Input
            id="closureStart"
            type="date"
            min={now}
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="closureEnd">Último dia (se for mais de um)</Label>
          <Input
            id="closureEnd"
            type="date"
            min={start || now}
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="closureNote">Motivo (opcional)</Label>
          <Input
            id="closureNote"
            maxLength={200}
            placeholder="Ex.: recesso de fim de ano"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        <Button type="button" disabled={!start || pending} onClick={add}>
          {pending ? <Loader2 className="animate-spin" /> : <Plus />}
          Adicionar
        </Button>
      </div>
    </div>
  );
}
