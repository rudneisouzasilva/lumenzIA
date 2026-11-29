import { cronRoute } from "@/lib/jobs/cron";
import { runRelationship } from "@/lib/jobs/relationship";

// A resposta ao pg_cron sai na hora; o trabalho roda depois, dentro deste limite.
export const maxDuration = 60;

/** Pós-atendimento e aniversários (todo dia, 09:00 em Brasília). Chamada pelo pg_cron. */
export const POST = cronRoute("relacionamento", () => runRelationship(50_000));
