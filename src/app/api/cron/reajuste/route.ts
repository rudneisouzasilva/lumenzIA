import { runPriceChanges } from "@/lib/billing/price-change";
import { cronRoute } from "@/lib/jobs/cron";

// A resposta ao pg_cron sai na hora; o trabalho roda depois, dentro deste limite.
export const maxDuration = 60;

/** Reajuste de preços: avisos, lembretes e troca na data (todo dia, 10:00 em Brasília). */
export const POST = cronRoute("reajuste", () => runPriceChanges(50_000));
