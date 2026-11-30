import { Suspense } from "react";
import type { Metadata } from "next";
import { Images } from "lucide-react";

import { PageHeader, PanelSkeleton } from "@/components/painel/page";
import { PageTabs } from "@/components/painel/page-tabs";
import { PhotoManager } from "@/components/painel/photo-manager";
import { getPanelContext } from "@/lib/painel/context";
import { getMediaLimits } from "@/lib/painel/media-limits";

export const metadata: Metadata = { title: "Fotos e vídeos" };

export default function PhotosPage() {
  return (
    <>
      <PageTabs group="conhecimento" />
      <PageHeader
        icon={Images}
        title="Fotos e vídeos"
        description="Antes e depois, ambiente, tabela de valores, vídeos curtos de procedimentos… A assistente envia no WhatsApp e no Instagram quando fizer sentido na conversa."
      />
      <Suspense fallback={<PanelSkeleton />}>
        <Photos />
      </Suspense>
    </>
  );
}

async function Photos() {
  const { supabase, clinic } = await getPanelContext();
  const [{ data, error }, limits] = await Promise.all([
    supabase
      .from("images")
      .select("id, storage_path, description, album, kind")
      .eq("clinic_id", clinic.id)
      .order("created_at"),
    getMediaLimits(supabase, clinic.id),
  ]);
  if (error) throw new Error(error.message);

  return (
    <PhotoManager
      clinicId={clinic.id}
      initialPhotos={data ?? []}
      limits={limits}
    />
  );
}
