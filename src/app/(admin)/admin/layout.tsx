import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";

import {
  AdminNavFor,
  AdminNavPlaceholder,
  AdminShell,
  ClinicPanelLink,
} from "@/components/admin/shell";
import { getAdminAreas } from "@/lib/admin/context";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: { default: "Equipe", template: "%s · Equipe LumenzIA" },
  robots: { index: false },
};

// Quem não é da equipe recebe 404 em cada página (getAdminContext), dentro do <Suspense> dela.
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <AdminShell
      nav={
        // As abas dependem de quem está logado: entram na hora do pedido.
        <Suspense fallback={<AdminNavPlaceholder />}>
          <NavForMe />
        </Suspense>
      }
      clinicLink={
        <Suspense fallback={null}>
          <ClinicLinkIfMember />
        </Suspense>
      }
    >
      {children}
    </AdminShell>
  );
}

/** Só as abas que a pessoa pode abrir. */
async function NavForMe() {
  return <AdminNavFor areas={await getAdminAreas()} />;
}

/** Só mostra "Painel da clínica" quando o login da equipe também participa de uma clínica. */
async function ClinicLinkIfMember() {
  // Só na hora do pedido: no build não há sessão (nem, no CI, as variáveis do Supabase).
  await connection();
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  if (!userId) return null;
  const { count } = await supabase
    .from("clinic_members")
    .select("clinic_id", { count: "exact", head: true })
    .eq("user_id", userId);
  return count ? <ClinicPanelLink /> : null;
}
