import { cronRoute } from "@/lib/jobs/cron";
import { runWeeklySummary } from "@/lib/jobs/weekly-summary";

// A resposta ao pg_cron sai na hora; o trabalho roda depois, dentro deste limite.
export const maxDuration = 60;

/** Manda o resumo semanal para as donas (segunda, 08:00 em Brasília). Chamada pelo pg_cron. */
export const POST = cronRoute("resumo", () => runWeeklySummary(50_000));
