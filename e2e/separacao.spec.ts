import { expect, test, type Page } from "@playwright/test";

/**
 * Pelo site de verdade: a dona de outra clínica entra no painel e não encontra nada dos pacientes
 * da Clínica Teste (Maria Teste e João Teste, do e2e/seed.mjs), nem nas telas nem nas planilhas.
 * As regras do banco são conferidas uma a uma em supabase/tests.
 */

const PASSWORD = process.env.E2E_PASSWORD ?? "Teste-12345";
const PATIENTS = /Maria Teste|João Teste|5511999990001|5511999990002/;

async function login(page: Page, email: string) {
  await page.goto("/entrar");
  await page.locator("input[type=email]").fill(email);
  await page.locator("input[type=password]").fill(PASSWORD);
  await page.locator("button[type=submit]").click();
  await page.waitForURL((url) => !url.pathname.startsWith("/entrar"));
}

test("outra clínica não vê os pacientes da Clínica Teste", async ({ page }) => {
  await login(page, "outra@teste.local");
  for (const path of [
    "/painel",
    "/painel/atendimento",
    "/painel/funil",
    "/painel/oportunidades",
    "/painel/retomadas",
    "/painel/relatorios",
  ]) {
    await page.goto(path);
    await page.waitForLoadState("load");
    await expect(page.locator("main:visible"), path).not.toContainText(
      PATIENTS,
    );
  }
  for (const path of [
    "/painel/funil/exportar",
    "/painel/relatorios/exportar",
  ]) {
    const r = await page.request.get(path);
    expect(r.status(), path).toBe(200);
    expect(await r.text(), path).not.toMatch(PATIENTS);
  }
});

test("a Clínica Teste continua vendo os próprios pacientes", async ({
  page,
}) => {
  // Controle: se este falhar, o teste de cima não está provando nada.
  await login(page, "dona@teste.local");
  const r = await page.request.get("/painel/funil/exportar");
  expect(await r.text()).toMatch(/Maria Teste/);
});
