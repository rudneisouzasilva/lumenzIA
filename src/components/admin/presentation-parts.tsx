"use client";

import { motion } from "motion/react";

import { cn } from "@/lib/utils";

/** Peças comuns às apresentações do /admin (comercial e passeio pelo painel). */

export type Ctx = { clinic: string };

export type Slide = {
  eyebrow: string;
  title: (c: Ctx) => string;
  text: string;
  bullets?: string[];
  /** O que falar neste passo (só aparece quando "Dica de fala" está ligada). */
  tip: string;
  visual: (c: Ctx) => React.ReactNode;
};

export type Deck = {
  id: string;
  label: string;
  description: string;
  /** Dica sobre quando usar esta apresentação. */
  when: string;
  slides: Slide[];
};

export function Frame({
  title,
  children,
  className,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.1 }}
      className={cn(
        "overflow-hidden rounded-2xl border bg-card shadow-2xl shadow-primary/10",
        className,
      )}
    >
      <div className="flex items-center gap-2 border-b bg-muted/40 px-4 py-2.5">
        <span className="size-2.5 rounded-full bg-rose-400/80" />
        <span className="size-2.5 rounded-full bg-amber-400/80" />
        <span className="size-2.5 rounded-full bg-emerald-400/80" />
        <span className="ml-2 truncate text-xs text-muted-foreground">
          {title}
        </span>
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </motion.div>
  );
}

export function Pop({
  delay = 0,
  className,
  children,
}: {
  delay?: number;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ delay, type: "spring", stiffness: 300, damping: 26 }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
