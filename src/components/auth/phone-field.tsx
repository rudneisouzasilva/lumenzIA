"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DEFAULT_COUNTRY,
  PHONE_COUNTRIES,
  splitPhone,
} from "@/lib/phone-countries";
import { cn } from "@/lib/utils";

/** (13) 99737-9065 enquanto a pessoa digita um número do Brasil. */
export function maskBrPhone(value: string) {
  const d = value.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10)
    return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/** Fora do Brasil, só números, espaços e hífens. */
function cleanIntl(value: string) {
  return value.replace(/[^\d\s-]/g, "").slice(0, 20);
}

/**
 * Celular com a escolha do país ao lado (Brasil já marcado). Entrega ao formulário um texto
 * "+<código> <número>", ou "" enquanto o número está vazio.
 */
export function PhoneField({
  label,
  value,
  onChange,
  onBlur,
  error,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  error?: string;
  placeholder?: string;
}) {
  const id = useId();
  const [initial] = useState(() =>
    splitPhone(value.startsWith("+") ? value : value ? `55${value}` : ""),
  );
  const [iso, setIso] = useState(initial.country.iso);
  const [local, setLocal] = useState(() =>
    initial.country.iso === "BR"
      ? maskBrPhone(initial.local)
      : cleanIntl(initial.local),
  );
  const country = PHONE_COUNTRIES.find((c) => c.iso === iso) ?? DEFAULT_COUNTRY;
  const isBr = country.iso === "BR";

  function emit(code: string, text: string) {
    onChange(text.replace(/\D/g, "") ? `+${code} ${text}` : "");
  }

  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <div className="relative shrink-0 rounded-md has-[select:focus-visible]:ring-[3px] has-[select:focus-visible]:ring-ring/50">
          {/* O que aparece é "BR +55"; por cima fica a lista de verdade, invisível, para escolher. */}
          <div
            aria-hidden
            className={cn(
              "flex h-10 items-center gap-1 rounded-md border border-input bg-background px-3 text-base shadow-xs md:text-sm dark:bg-input/30",
              error && "border-destructive",
            )}
          >
            <span className="text-xs font-medium text-muted-foreground">
              {country.iso}
            </span>
            <span className="tabular-nums">+{country.code}</span>
            <ChevronDown className="size-3.5 text-muted-foreground" />
          </div>
          <select
            aria-label="País do celular"
            value={iso}
            onChange={(e) => {
              const next =
                PHONE_COUNTRIES.find((c) => c.iso === e.target.value) ??
                DEFAULT_COUNTRY;
              const text =
                next.iso === "BR" ? maskBrPhone(local) : cleanIntl(local);
              setIso(next.iso);
              setLocal(text);
              emit(next.code, text);
            }}
            className="absolute inset-0 cursor-pointer opacity-0"
          >
            {PHONE_COUNTRIES.map((c) => (
              <option key={c.iso} value={c.iso}>
                {c.name} (+{c.code})
              </option>
            ))}
          </select>
        </div>
        <Input
          id={id}
          type="tel"
          inputMode="tel"
          autoComplete={isBr ? "tel-national" : "tel-local"}
          placeholder={
            isBr
              ? (placeholder ?? "(11) 99999-9999")
              : "Número com código de área"
          }
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          value={local}
          onBlur={onBlur}
          onChange={(e) => {
            const text = isBr
              ? maskBrPhone(e.target.value)
              : cleanIntl(e.target.value);
            setLocal(text);
            emit(country.code, text);
          }}
        />
      </div>
      <AnimatePresence initial={false}>
        {error && (
          <motion.p
            id={`${id}-error`}
            role="alert"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="text-sm text-destructive"
          >
            {error}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
