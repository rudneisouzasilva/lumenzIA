import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

/** Primeiro dia do mês atual no horário de Brasília (AAAA-MM-01), como a contagem no banco. */
function currentMonth() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${get("year")}-${get("month")}-01`;
}

/**
 * Quantas mensagens do Testar assistente a clínica usou neste mês e qual é o limite dela
 * (a equipe LumenzIA muda o limite na ficha da clínica no admin).
 */
export async function getTestUsage(clinicId: string) {
  const admin = createAdminClient();
  const [clinicRes, usageRes] = await Promise.all([
    admin
      .from("clinics")
      .select("test_monthly_limit")
      .eq("id", clinicId)
      .single(),
    admin
      .from("test_usage")
      .select("messages")
      .eq("clinic_id", clinicId)
      .eq("month", currentMonth())
      .maybeSingle(),
  ]);
  if (clinicRes.error) throw new Error(clinicRes.error.message);
  if (usageRes.error) throw new Error(usageRes.error.message);
  return {
    used: usageRes.data?.messages ?? 0,
    limit: clinicRes.data.test_monthly_limit,
  };
}
