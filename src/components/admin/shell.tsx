"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeft,
  BellRing,
  Building2,
  Gift,
  LogOut,
  Presentation,
  Tags,
  Rocket,
  ScrollText,
  ShieldCheck,
  UserCog,
  Wallet,
} from "lucide-react";
import { motion } from "motion/react";

import { signOut } from "@/app/(auth)/actions";
import { LogoMark } from "@/components/site/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import type { AdminSection } from "@/lib/admin/areas";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  label: string;
  icon: typeof Building2;
  area: AdminSection;
};

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: "Clientes",
    items: [
      { href: "/admin", label: "Clientes", icon: Building2, area: "clientes" },
      {
        href: "/admin/apresentacao",
        label: "Apresentação",
        icon: Presentation,
        area: "apresentacao",
      },
    ],
  },
  {
    title: "Financeiro",
    items: [
      {
        href: "/admin/faturamento",
        label: "Faturamento",
        icon: Wallet,
        area: "faturamento",
      },
      { href: "/admin/planos", label: "Planos", icon: Tags, area: "planos" },
      {
        href: "/admin/acessos",
        label: "Cortesias",
        icon: Gift,
        area: "cortesias",
      },
    ],
  },
  {
    title: "Sistema",
    items: [
      {
        href: "/admin/avisos",
        label: "Avisos de erro",
        icon: BellRing,
        area: "avisos",
      },
      {
        href: "/admin/auditoria",
        label: "Auditoria",
        icon: ScrollText,
        area: "auditoria",
      },
      {
        href: "/admin/lancamento",
        label: "Lançamento",
        icon: Rocket,
        area: "lancamento",
      },
      {
        href: "/admin/equipe",
        label: "Quem acessa",
        icon: UserCog,
        area: "equipe",
      },
    ],
  },
];

function isActive(pathname: string, href: string) {
  return href === "/admin"
    ? pathname === "/admin" || pathname.startsWith("/admin/clinicas")
    : pathname === href || pathname.startsWith(`${href}/`);
}

/** Moldura do painel da equipe LumenzIA: abas no topo, sem a barra lateral da clínica. */
export function AdminShell({
  children,
  clinicLink,
  nav,
}: {
  children: React.ReactNode;
  /** Abas do topo, já filtradas pelo que a pessoa pode abrir (ver AdminNavFor). */
  nav: React.ReactNode;
  /** Atalho para o painel da clínica; só aparece para quem da equipe também tem uma clínica. */
  clinicLink?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-svh min-w-0 flex-1 flex-col overflow-x-clip">
      <header className="sticky top-0 z-30 border-b bg-background/75 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
          <Link
            href="/admin"
            className="flex items-center gap-2 font-display text-xl font-semibold tracking-tight"
          >
            <LogoMark className="shrink-0" />
            <span className="hidden sm:inline">
              Lumenz<span className="text-primary">IA</span>
            </span>
          </Link>
          <span className="flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
            <ShieldCheck className="size-3.5" />
            Equipe
          </span>
          <div className="ml-auto flex items-center gap-1">
            {clinicLink}
            <ThemeToggle />
            <form action={signOut}>
              <Button
                variant="ghost"
                size="icon"
                type="submit"
                aria-label="Sair"
                title="Sair"
              >
                <LogOut />
              </Button>
            </form>
          </div>
        </div>
        {nav}
      </header>
      <main className="relative mx-auto w-full max-w-7xl min-w-0 flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-40 left-1/2 -z-10 size-[36rem] -translate-x-1/2 rounded-full bg-primary/8 blur-3xl"
        />
        {children}
      </main>
    </div>
  );
}

/** Abas que a pessoa pode abrir (o servidor confere de novo em cada página). */
export function AdminNavFor({ areas }: { areas: readonly string[] }) {
  return <AdminNav pathname={usePathname()} areas={areas} />;
}

/** Enquanto as abas liberadas carregam: a barra vazia, na mesma altura. */
export function AdminNavPlaceholder() {
  return <AdminNav pathname="" areas={[]} />;
}

function AdminNav({
  pathname,
  areas,
}: {
  pathname: string;
  areas: readonly string[];
}) {
  const groups = NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((item) => areas.includes(item.area)),
  })).filter((g) => g.items.length);
  return (
    <nav className="mx-auto flex h-11 max-w-7xl overflow-x-auto overflow-y-hidden px-4 sm:px-6">
      {groups.map((group, i) => (
        <div
          key={group.title}
          role="group"
          aria-label={group.title}
          className="flex shrink-0 items-center gap-1"
        >
          {i > 0 && (
            <span aria-hidden className="mx-2 h-5 w-px shrink-0 bg-border" />
          )}
          {group.items.length > 1 && (
            <span className="hidden pr-1 text-[11px] font-medium tracking-wide text-muted-foreground/70 uppercase lg:inline">
              {group.title}
            </span>
          )}
          {group.items.map((item) => {
            const active = isActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex h-11 items-center gap-2 px-3 text-sm whitespace-nowrap transition-colors",
                  active
                    ? "font-medium text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-4" />
                {item.label}
                {active && (
                  <motion.span
                    layoutId="admin-tab"
                    aria-hidden
                    className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-primary"
                  />
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

export function ClinicPanelLink() {
  return (
    <Button asChild variant="ghost" size="sm">
      <Link href="/painel">
        <ArrowLeft />
        <span className="hidden sm:inline">Painel da clínica</span>
      </Link>
    </Button>
  );
}
