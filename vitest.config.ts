import path from "node:path";

import { defineConfig } from "vitest/config";

/**
 * Testes rápidos (sem banco, sem IA, sem internet): regras de cobrança, assinatura dos avisos
 * externos, agenda e tarefas automáticas. Rodam no GitHub a cada PR (job "check") e com
 * `npm test`. Os testes que precisam do banco ficam em e2e/ (Playwright).
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      // Só impede que o código do servidor vá para o navegador; nos testes não faz nada.
      "server-only": path.resolve(__dirname, "tests/support/empty.ts"),
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    env: { TZ: "UTC" },
  },
});
