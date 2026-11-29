import { defineConfig, devices } from "@playwright/test";

/**
 * Testes de ponta a ponta: o site de verdade (build de produção) contra o Supabase local com os
 * dados de e2e/seed.mjs. Rodam no GitHub a cada PR (.github/workflows/ci.yml, job "e2e").
 * Local: `supabase start`, exportar as chaves locais, `node e2e/seed.mjs`, `npm run build` e
 * `npm run test:e2e`.
 */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 120_000,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "npm run start -- -p 3000",
        url: "http://localhost:3000",
        reuseExistingServer: true,
        timeout: 60_000,
      },
});
