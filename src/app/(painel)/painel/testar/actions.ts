"use server";

import { z } from "zod";

import { AiError, generateReply, loadAssistantContext } from "@/lib/ai/engine";
import { getActionContext } from "@/lib/painel/context";
import { createAdminClient } from "@/lib/supabase/admin";
import { publicImageUrl } from "@/lib/storage";
import { getTestUsage } from "@/lib/test-usage";

const testSchema = z.object({
  message: z.string().trim().min(1).max(1000),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "model"]),
        text: z.string().max(4000),
      }),
    )
    .max(40),
  sentImageIds: z.array(z.uuid()).max(50),
  /** Marcar, buscar e cancelar de verdade no Google Agenda (eventos de teste). */
  realGoogle: z.boolean().optional(),
});

/** O que vai de verdade ao Google Agenda quando a opção está ligada (o resto é simulado). */
const REAL_ACTIONS = [
  "criar_agendamento",
  "consultar_agendamentos",
  "cancelar_agendamento",
];

export type TestReply =
  | {
      ok: true;
      reply: string;
      images: { id: string; url: string; description: string; kind: string }[];
      toolCalls: {
        name: string;
        args: Record<string, unknown>;
        /** Feito de verdade na agenda (não simulado). */
        real: boolean;
      }[];
      needsHuman: boolean;
      /** Mensagens de teste usadas neste mês e o limite da clínica. */
      testsUsed: number;
      testsLimit: number;
    }
  | { ok: false; error: string };

/**
 * Aba Testar: a mesma IA do WhatsApp, com o que está salvo no painel. Nada é gravado, nada vai
 * para o WhatsApp, não conta na cota e a agenda só é simulada. O histórico e as fotos já
 * mostradas ficam no navegador e voltam a cada mensagem.
 */
export async function testAssistant(input: unknown): Promise<TestReply> {
  const parsed = testSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Escreva uma mensagem de até 1000 caracteres." };
  }
  const ctx = await getActionContext("testar");
  if ("error" in ctx) return { ok: false, error: ctx.error };

  const { message, history, sentImageIds, realGoogle } = parsed.data;

  // Limite por clínica (a equipe LumenzIA muda no admin). Conta a mensagem antes de chamar a
  // IA; null = o limite do mês já tinha acabado.
  let limit: number;
  try {
    ({ limit } = await getTestUsage(ctx.clinic.id));
  } catch (e) {
    console.error("[testar] limite:", (e as Error).message);
    return {
      ok: false,
      error: "Não foi possível testar agora. Tente de novo.",
    };
  }
  const { data: used, error: usageError } = await createAdminClient().rpc(
    "consume_test_message",
    { p_clinic_id: ctx.clinic.id, p_limit: limit },
  );
  if (usageError) {
    console.error("[testar] limite:", usageError.message);
    return {
      ok: false,
      error: "Não foi possível testar agora. Tente de novo.",
    };
  }
  if (used === null) {
    return {
      ok: false,
      error:
        limit === 0
          ? "O Testar assistente está pausado para a sua clínica. Fale com a equipe LumenzIA."
          : `O limite de ${limit} mensagens de teste deste mês acabou. Ele volta no dia 1º. As conversas de verdade com os pacientes continuam normalmente.`,
    };
  }

  try {
    const { integration, ...context } = await loadAssistantContext(
      ctx.supabase,
      ctx.clinic.id,
    );
    const out = await generateReply({
      context,
      history: [...history.slice(-20), { role: "user", text: message }],
      sentImageIds,
      agenda: integration?.enabled
        ? { kind: "simulate", integration, realGoogle: Boolean(realGoogle) }
        : null,
      followUp: { kind: "simulate" },
      closing: { kind: "simulate" },
    });
    return {
      ok: true,
      reply: out.text,
      images: out.images.map((img) => ({
        id: img.id,
        url: publicImageUrl(img.storage_path),
        description: img.description,
        kind: img.kind ?? "foto",
      })),
      toolCalls: out.toolCalls.map(({ name, args }) => ({
        name,
        args,
        // Horários livres sempre vêm da agenda real; o resto só com a opção ligada.
        real:
          name === "consultar_disponibilidade"
            ? Boolean(integration?.enabled)
            : Boolean(realGoogle) &&
              integration?.mode === "google" &&
              REAL_ACTIONS.includes(name),
      })),
      needsHuman: out.needsHuman,
      testsUsed: used,
      testsLimit: limit,
    };
  } catch (e) {
    if (e instanceof AiError) return { ok: false, error: e.message };
    console.error("[testar]", (e as Error).message);
    return {
      ok: false,
      error: "Não foi possível testar agora. Tente de novo em instantes.",
    };
  }
}
