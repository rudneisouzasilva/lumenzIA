import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Link2 } from "lucide-react";

import { ListEditor } from "@/components/painel/list-editor";
import { PageHeader, PanelSkeleton } from "@/components/painel/page";
import { PageTabs } from "@/components/painel/page-tabs";
import { getPanelContext } from "@/lib/painel/context";
import { getListItems } from "@/lib/painel/data";
import { getMediaLimits } from "@/lib/painel/media-limits";

export const metadata: Metadata = { title: "Links" };

export default function LinksPage() {
  return (
    <>
      <PageTabs group="conhecimento" />
      <PageHeader
        icon={Link2}
        title="Links"
        description="Reels, vídeos do YouTube, site, localização... A assistente manda o link no WhatsApp e no Instagram quando combinar com a conversa."
      />
      <Suspense fallback={<PanelSkeleton />}>
        <Items />
      </Suspense>
    </>
  );
}

async function Items() {
  const { supabase, clinic } = await getPanelContext();
  const [items, limits, { data: settings }] = await Promise.all([
    getListItems("clinic_links"),
    getMediaLimits(supabase, clinic.id),
    supabase
      .from("clinics")
      .select("google_review_url")
      .eq("id", clinic.id)
      .maybeSingle(),
  ]);
  return (
    <div className="space-y-4">
      <p className="rounded-xl bg-muted/50 p-4 text-sm text-muted-foreground">
        {settings?.google_review_url ? (
          <>
            O link de avaliação no Google já está cadastrado em{" "}
            <Link
              href="/painel/avisos"
              className="text-primary hover:underline"
            >
              Avisos
            </Link>
            : a assistente envia quando alguém quiser avaliar a clínica, sem
            precisar repetir aqui.
          </>
        ) : (
          <>
            Para a assistente enviar o link de avaliação no Google, cadastre ele
            em{" "}
            <Link
              href="/painel/avisos"
              className="text-primary hover:underline"
            >
              Avisos
            </Link>
            , no pós-atendimento.
          </>
        )}
      </p>
      <ListEditor
        kind="clinic_links"
        initialItems={items}
        limit={limits.link}
      />
    </div>
  );
}
