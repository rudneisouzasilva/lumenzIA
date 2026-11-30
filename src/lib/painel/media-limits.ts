import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/supabase/database.types";
import { DEFAULT_MEDIA_LIMITS } from "@/lib/painel/validation";

export type MediaLimits = { photo: number; video: number; link: number };

/**
 * Quantas fotos, vídeos e links esta clínica pode cadastrar (a equipe LumenzIA muda na ficha da
 * clínica no admin). Sem leitura, vale o padrão.
 */
export async function getMediaLimits(
  supabase: SupabaseClient<Database>,
  clinicId: string,
): Promise<MediaLimits> {
  const { data } = await supabase
    .from("clinics")
    .select("photo_limit, video_limit, link_limit")
    .eq("id", clinicId)
    .maybeSingle();
  return {
    photo: data?.photo_limit ?? DEFAULT_MEDIA_LIMITS.photo,
    video: data?.video_limit ?? DEFAULT_MEDIA_LIMITS.video,
    link: data?.link_limit ?? DEFAULT_MEDIA_LIMITS.link,
  };
}

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

export function mediaLimitMessage(kind: "foto" | "video", limit: number) {
  if (limit <= 0) {
    return kind === "video"
      ? "O envio de vídeos não está liberado para a sua clínica. Fale com a LumenzIA."
      : "O envio de fotos não está liberado para a sua clínica. Fale com a LumenzIA.";
  }
  return kind === "video"
    ? `Sua clínica pode ter até ${plural(limit, "vídeo", "vídeos")}. Exclua um para enviar outro.`
    : `Sua clínica pode ter até ${plural(limit, "foto", "fotos")}. Exclua uma para enviar outra.`;
}

export function linkLimitMessage(limit: number) {
  return limit <= 0
    ? "O cadastro de links não está liberado para a sua clínica. Fale com a LumenzIA."
    : `Sua clínica pode ter até ${plural(limit, "link", "links")}. Exclua um para cadastrar outro.`;
}
