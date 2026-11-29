import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import webpush from "web-push";

import type { Database } from "@/lib/supabase/database.types";

type Admin = SupabaseClient<Database>;

/**
 * Avisos no celular ou no computador (painel instalado como app). Chaves VAPID na Vercel:
 * VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY (gerar uma vez com `npx web-push generate-vapid-keys`).
 * Sem as chaves, nada é enviado e o botão de ativar não aparece.
 */
export function pushPublicKey() {
  const key = process.env.VAPID_PUBLIC_KEY?.trim();
  return key && process.env.VAPID_PRIVATE_KEY?.trim() ? key : null;
}

let configured = false;
function configure() {
  const publicKey = pushPublicKey();
  if (!publicKey) return false;
  if (!configured) {
    const site =
      process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://lumenzia.com.br";
    webpush.setVapidDetails(
      site.startsWith("https://") ? site : "https://lumenzia.com.br",
      publicKey,
      process.env.VAPID_PRIVATE_KEY!.trim(),
    );
    configured = true;
  }
  return true;
}

/**
 * Manda o aviso para os aparelhos de quem pode abrir as Conversas na clínica. O texto não leva
 * dados do paciente: aparece na tela bloqueada. Aparelho que saiu (404/410) é apagado.
 */
export async function pushToClinic(
  admin: Admin,
  clinicId: string,
  notice: { title: string; body: string; url: string },
) {
  if (!configure()) return;
  const [{ data: subs }, { data: members }] = await Promise.all([
    admin
      .from("push_subscriptions")
      .select("id, user_id, endpoint, p256dh, auth")
      .eq("clinic_id", clinicId),
    admin
      .from("clinic_members")
      .select("user_id, role, permissions")
      .eq("clinic_id", clinicId),
  ]);
  const allowed = new Set(
    (members ?? [])
      .filter(
        (m) =>
          m.role === "owner" ||
          m.permissions === null ||
          m.permissions.includes("conversas"),
      )
      .map((m) => m.user_id),
  );
  const payload = JSON.stringify(notice);
  await Promise.all(
    (subs ?? [])
      .filter((s) => allowed.has(s.user_id))
      .map(async (s) => {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            payload,
            { TTL: 3600, urgency: "high", timeout: 5000 },
          );
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) {
            await admin.from("push_subscriptions").delete().eq("id", s.id);
          } else {
            console.error("[push]", status ?? "", (e as Error).message);
          }
        }
      }),
  );
}
