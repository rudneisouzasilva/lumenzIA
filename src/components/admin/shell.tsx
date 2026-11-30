"use client";

import { Suspense } from "react";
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
  Wallet,
} from "lucide-react";
import { motion } from "motion/react";

import { signOut } from "@/app/(auth)/actions";
import { LogoMark } from "@/components/site/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const NAV_GROUPS = [
  {
    title: "Clientes",
    items: [
      { href: "/admin", label: "Clientes", icon: Building2 },
      {
        href: "/admin/apresentacao",
        label: "Apresentação",
        icon: Presentation,
      },
    ],
  },
  {
    title: "Financeiro",
    items: [
      { href: "/admin/faturamento", label: "Faturamento", icon: Wallet },
      { href: "/admin/planos", label: "Planos", icon: Tags },
      { href: "/admin/acessos", label: "Cortesias", icon: Gift },
    ],
  },
  {
    title: "Sistema",
    items: [
      { href: "/admin/avisos", label: "Avisos de erro", icon: BellRing },
      { href: "/admin/auditoria", label: "Auditoria", icon: ScrollText },
      { href: "/admin/lancamento", label: "Lançamento", icon: Rocket },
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
}: {
  children: React.ReactNode;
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
        {/* Na ficha da clínica o endereço só existe na hora do pedido: as abas entram depois. */}
        <Suspense fallback={<AdminNav pathname="" />}>
          <LiveAdminNav />
        </Suspense>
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

function LiveAdminNav() {
  return <AdminNav pathname={usePathname()} />;
}

function AdminNav({ pathname }: { pathname: string }) {
  return (
    <nav className="mx-auto flex max-w-7xl overflow-x-auto overflow-y-hidden px-4 sm:px-6">
      {NAV_GROUPS.map((group, i) => (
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
