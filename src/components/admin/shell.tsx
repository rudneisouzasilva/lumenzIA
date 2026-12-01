"use client";

import {
  createContext,
  useContext,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeft,
  BellRing,
  Building2,
  Handshake,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Presentation,
  Tags,
  TicketPercent,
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
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  label: string;
  icon: typeof Building2;
  /** Com uma lista, aparece para quem tem qualquer uma das abas. */
  area: AdminSection | AdminSection[];
};

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: "Comercial",
    items: [
      { href: "/admin", label: "Clientes", icon: Building2, area: "clientes" },
      {
        href: "/admin/vendas",
        label: "Vendas",
        icon: Handshake,
        area: "vendas",
      },
      {
        href: "/admin/cupons",
        label: "Cupons e cortesias",
        icon: TicketPercent,
        area: ["vendas", "cortesias"],
      },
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

/** Fecha o menu do celular quando a pessoa escolhe uma aba. */
const CloseMobileNav = createContext<(() => void) | null>(null);
/** Menu lateral recolhido: só os ícones. */
const NavCollapsed = createContext(false);

// Menu recolhido é preferência do navegador (como no painel da clínica, mas guardada à parte).
const COLLAPSED_KEY = "lumenzia:admin-menu-collapsed";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function readCollapsed() {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

function writeCollapsed(value: boolean) {
  try {
    localStorage.setItem(COLLAPSED_KEY, value ? "1" : "0");
  } catch {
    // Navegação privada: a preferência só vale até recarregar.
  }
  listeners.forEach((l) => l());
}

/** Moldura do painel da equipe LumenzIA: menu lateral (como o painel da clínica). */
export function AdminShell({
  children,
  clinicLink,
  nav,
}: {
  children: React.ReactNode;
  /** Abas do menu, já filtradas pelo que a pessoa pode abrir (ver AdminNavFor). */
  nav: React.ReactNode;
  /** Atalho para o painel da clínica; só aparece para quem da equipe também tem uma clínica. */
  clinicLink?: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const collapsed = useSyncExternalStore(subscribe, readCollapsed, () => false);
  return (
    <div className="flex min-h-svh flex-1">
      <aside
        className={cn(
          "sticky top-0 hidden h-svh shrink-0 flex-col border-r bg-card/50 backdrop-blur-xl transition-[width] duration-300 md:flex",
          collapsed ? "w-[4.5rem]" : "w-60",
        )}
      >
        <div
          className={cn(
            "flex h-16 items-center gap-2 overflow-hidden px-4",
            collapsed && "justify-center px-0",
          )}
        >
          {collapsed ? (
            <Link href="/admin" aria-label="Início do admin">
              <LogoMark className="shrink-0" />
            </Link>
          ) : (
            <Brand />
          )}
        </div>
        <NavCollapsed.Provider value={collapsed}>{nav}</NavCollapsed.Provider>
        <div className="border-t p-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => writeCollapsed(!collapsed)}
            className={cn(
              "w-full justify-start text-muted-foreground",
              collapsed && "justify-center",
            )}
            aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
            title={collapsed ? "Expandir menu" : undefined}
          >
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            {!collapsed && "Recolher menu"}
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col overflow-x-clip">
        <header className="sticky top-0 z-30 border-b bg-background/75 backdrop-blur-xl">
          <div className="flex h-16 items-center gap-2 px-4 sm:px-6">
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden"
              aria-label="Abrir menu"
              onClick={() => setMobileOpen(true)}
            >
              <Menu />
            </Button>
            <span className="md:hidden">
              <Brand compact />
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
        </header>
        <main className="relative mx-auto w-full max-w-7xl min-w-0 flex-1 px-4 py-8 sm:px-6 sm:py-10">
          <div
            aria-hidden
            className="pointer-events-none absolute -top-40 left-1/2 -z-10 size-[36rem] -translate-x-1/2 rounded-full bg-primary/8 blur-3xl"
          />
          {children}
        </main>
      </div>

      <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
        <DialogContent
          className="top-0 left-0 flex h-full max-w-72 translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-y-0 border-l-0 p-0 data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left sm:max-w-72"
          aria-describedby={undefined}
        >
          <DialogTitle className="flex h-16 items-center gap-2 px-4">
            <Brand />
          </DialogTitle>
          <CloseMobileNav.Provider value={() => setMobileOpen(false)}>
            {nav}
          </CloseMobileNav.Provider>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <>
      <Link
        href="/admin"
        className="flex items-center gap-2 font-display text-xl font-semibold tracking-tight"
      >
        <LogoMark className="shrink-0" />
        <span className={cn(compact && "hidden sm:inline")}>
          Lumenz<span className="text-primary">IA</span>
        </span>
      </Link>
      <span className="flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
        <ShieldCheck className="size-3.5" />
        Equipe
      </span>
    </>
  );
}

/** Abas que a pessoa pode abrir (o servidor confere de novo em cada página). */
export function AdminNavFor({ areas }: { areas: readonly string[] }) {
  return <AdminNav pathname={usePathname()} areas={areas} />;
}

/** Enquanto as abas liberadas carregam: o menu vazio. */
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
  const close = useContext(CloseMobileNav);
  // No celular o menu abre inteiro, mesmo com a lateral recolhida no computador.
  const collapsed = useContext(NavCollapsed) && !close;
  const groups = NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((item) =>
      (Array.isArray(item.area) ? item.area : [item.area]).some((a) =>
        areas.includes(a),
      ),
    ),
  })).filter((g) => g.items.length);
  return (
    <nav
      aria-label="Menu da equipe"
      className="flex-1 space-y-6 overflow-y-auto px-3 py-4"
    >
      {groups.map((group) => (
        <div key={group.title} role="group" aria-label={group.title}>
          <p
            className={cn(
              "mb-2 px-3 text-xs font-medium tracking-wide text-muted-foreground uppercase",
              collapsed && "sr-only",
            )}
          >
            {group.title}
          </p>
          <ul className="space-y-1">
            {group.items.map((item) => {
              const active = isActive(pathname, item.href);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={close ?? undefined}
                    aria-current={active ? "page" : undefined}
                    title={collapsed ? item.label : undefined}
                    className={cn(
                      "relative flex h-9 items-center gap-3 rounded-lg px-3 text-sm transition-colors",
                      collapsed && "justify-center px-0",
                      active
                        ? "font-medium text-primary"
                        : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId={close ? "admin-nav-mobile" : "admin-nav"}
                        aria-hidden
                        className="absolute inset-0 rounded-lg bg-primary/10"
                        transition={{
                          type: "spring",
                          stiffness: 420,
                          damping: 34,
                        }}
                      />
                    )}
                    <Icon className="relative size-4 shrink-0" />
                    <span
                      className={cn(
                        "relative truncate",
                        collapsed && "sr-only",
                      )}
                    >
                      {item.label}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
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
