import { existsSync, readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { totp } from "./totp";

/**
 * Passa por todas as telas com os quatro tipos de acesso e por algumas ações do dia a dia. Quebra
 * se alguma tela der erro 500, mostrar a tela de erro, ou deixar entrar (ou barrar) quem não
 * devia. Dados: e2e/seed.mjs.
 */

const PASSWORD = process.env.E2E_PASSWORD ?? "Teste-12345";

const MFA_FILE = "e2e/.mfa.json"; // gravado pelo e2e/seed.mjs (roda da raiz do projeto)
const MFA_SECRETS: Record<string, string> = existsSync(MFA_FILE)
  ? JSON.parse(readFileSync(MFA_FILE, "utf8"))
  : {};

const PUBLIC = [
  "/",
  "/planos",
  "/privacidade",
  "/termos",
  "/exclusao-de-dados",
  "/entrar",
  "/cadastro",
  "/recuperar-senha",
];

const PANEL = [
  "",
  "agenda",
  "analise",
  "assistente",
  "atendimento",
  "avisos",
  "comecar",
  "conta",
  "conversas-anteriores",
  "dados-agendamento",
  "equipe",
  "faqs",
  "fotos",
  "funil",
  "horarios",
  "instagram",
  "links",
  "mensagens",
  "motivos",
  "oportunidades",
  "perguntas",
  "preencher",
  "procedimentos",
  "profissionais",
  "relatorios",
  "retomadas",
  "testar",
  "whatsapp",
].map((p) => (p ? `/painel/${p}` : "/painel"));

const ADMIN = [
  "/admin",
  "/admin/auditoria",
  "/admin/avisos",
  "/admin/cupons",
  "/admin/equipe",
  "/admin/faturamento",
  "/admin/lancamento",
  "/admin/planos",
  "/admin/vendas",
];

/** Telas que a equipe de teste pode abrir (seed: Conversas e Funil). */
const STAFF_ALLOWED = new Set([
  "/painel",
  "/painel/atendimento",
  "/painel/funil",
  "/painel/oportunidades",
  "/painel/conta",
  "/painel/comecar",
]);

const ERROR_TEXT = /Não foi possível carregar esta tela|Application error/i;

async function login(page: Page, email: string) {
  await page.goto("/entrar");
  await page.locator("input[type=email]").fill(email);
  await page.locator("input[type=password]").fill(PASSWORD);
  await page.locator("button[type=submit]").click();
  await page.waitForURL((url) => !url.pathname.startsWith("/entrar"));
  // Equipe LumenzIA: o /admin pede o código do app autenticador (chaves do e2e/seed.mjs).
  const secret = MFA_SECRETS[email];
  if (!secret) return;
  await page.waitForURL("**/verificacao**");
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.locator("#mfa-code").fill(totp(secret));
    await page.getByRole("button", { name: "Confirmar" }).click();
    try {
      await page.waitForURL((url) => !url.pathname.startsWith("/verificacao"), {
        timeout: 10_000,
      });
      return;
    } catch {
      // O mesmo código não vale duas vezes: espera o próximo (30 s).
      await page.waitForTimeout(30_000 - (Date.now() % 30_000) + 1_000);
    }
  }
  throw new Error(`${email}: código do app autenticador recusado`);
}

/** Abre a tela e devolve onde parou, falhando em erro 500, erro de página ou tela de erro. */
async function visit(page: Page, path: string) {
  const problems: string[] = [];
  const onError = (e: Error) => problems.push(`erro na página: ${e.message}`);
  page.on("pageerror", onError);
  const response = await page.goto(path);
  await page.waitForLoadState("load");
  page.off("pageerror", onError);
  expect(response?.status() ?? 0, `${path}: status`).toBeLessThan(500);
  await expect(page.locator("body"), `${path}: tela de erro`).not.toContainText(
    ERROR_TEXT,
  );
  expect(problems, path).toEqual([]);
  return new URL(page.url()).pathname;
}

test("visitante: páginas públicas abrem e o painel pede login", async ({
  page,
}) => {
  for (const path of PUBLIC) expect(await visit(page, path)).toBe(path);
  for (const path of [...PANEL, ...ADMIN, "/assinatura"]) {
    expect(await visit(page, path), path).toBe("/entrar");
  }
  const manifest = await page.request.get("/manifest.webmanifest");
  expect(manifest.status()).toBe(200);
  expect((await manifest.json()).start_url).toBe("/painel");
  expect((await page.request.get("/sw.js")).status()).toBe(200);
  const notFound = await page.goto("/nao-existe");
  expect(notFound?.status()).toBe(404);
});

test("dona: todas as telas do painel abrem; admin não", async ({ page }) => {
  await login(page, "dona@teste.local");
  for (const path of [...PANEL, "/assinatura"]) {
    expect(await visit(page, path), path).toBe(path);
  }
  for (const path of ADMIN)
    expect(await visit(page, path), path).toBe("/painel");
});

test("equipe: só as telas liberadas", async ({ page }) => {
  await login(page, "equipe@teste.local");
  for (const path of PANEL) {
    const landed = await visit(page, path);
    expect(landed, path).toBe(STAFF_ALLOWED.has(path) ? path : "/painel");
  }
  for (const path of ADMIN)
    expect(await visit(page, path), path).toBe("/painel");
});

test("admin: telas do admin abrem; painel de clínica não", async ({ page }) => {
  await login(page, "admin@teste.local");
  for (const path of ADMIN) expect(await visit(page, path), path).toBe(path);
  // Cortesias agora ficam em Cupons e cortesias; o link antigo leva para lá.
  expect(await visit(page, "/admin/acessos")).toBe("/admin/cupons");
  expect(await visit(page, "/painel")).toBe("/admin");
});

test("admin só com Faturamento: as outras abas não abrem nem somem do menu à toa", async ({
  page,
}) => {
  await login(page, "financeiro@teste.local");
  expect(await visit(page, "/admin/faturamento")).toBe("/admin/faturamento");
  // O menu do admin fica na lateral (no celular, numa janela aberta pelo botão de menu).
  const nav = page.getByRole("navigation", { name: "Menu da equipe" });
  await expect(nav.getByRole("link", { name: "Faturamento" })).toBeVisible();
  for (const name of [
    "Clientes",
    "Vendas",
    "Cupons",
    "Planos",
    "Cortesias",
    "Quem acessa",
  ])
    await expect(nav.getByRole("link", { name })).toHaveCount(0);
  for (const path of ADMIN.filter((p) => p !== "/admin/faturamento")) {
    await page.goto(path);
    await page.waitForURL("**/admin/faturamento");
  }
  await page.goto("/painel");
  await page.waitForURL("**/admin/faturamento");
});

test("exportações: CSV para a dona, negado para a equipe", async ({
  browser,
}) => {
  const owner = await browser.newPage();
  await login(owner, "dona@teste.local");
  for (const path of [
    "/painel/funil/exportar",
    "/painel/relatorios/exportar",
  ]) {
    const r = await owner.request.get(path);
    expect(r.status(), path).toBe(200);
    expect(r.headers()["content-type"], path).toContain("text/csv");
  }
  const staff = await browser.newPage();
  await login(staff, "equipe@teste.local");
  const r = await staff.request.get("/painel/funil/exportar", {
    maxRedirects: 0,
  });
  expect(r.status()).toBeGreaterThanOrEqual(300);
});

test("dona: adicionar procedimento e ver ao voltar para a tela", async ({
  page,
}) => {
  await login(page, "dona@teste.local");
  await page.goto("/painel/procedimentos");
  await page.getByRole("button", { name: "Adicionar procedimento" }).click();
  await page.getByLabel("Procedimento", { exact: true }).fill("Peeling e2e");
  await page.getByRole("button", { name: "Adicionar", exact: true }).click();
  await expect(page.getByText("Peeling e2e").first()).toBeVisible();

  const nav = page.getByRole("navigation").first();
  await nav.getByRole("link", { name: "Início", exact: true }).click();
  await page.waitForURL("**/painel");
  await nav.getByRole("link", { name: "Procedimentos", exact: true }).click();
  await expect(page.getByText("Peeling e2e").first()).toBeVisible();
});

test("dona: assumir e devolver conversa atualiza o Início", async ({
  page,
}) => {
  await login(page, "dona@teste.local");
  // O Next guarda telas já abertas montadas e escondidas: olha só o Início visível.
  const home = page
    .locator("main:visible")
    .filter({ hasText: "O dia da clínica" });
  await expect(home).toContainText("Maria Teste");

  await page.goto("/painel/atendimento");
  await page.getByText("Maria Teste").first().click();
  await page.getByRole("button", { name: "Assumir conversa" }).click();
  await expect(page.getByRole("button", { name: /Devolver/ })).toBeVisible();

  await page
    .getByRole("navigation")
    .first()
    .getByRole("link", { name: "Início", exact: true })
    .click();
  await page.waitForURL("**/painel");
  await expect(home).toContainText("Ninguém esperando a equipe agora");

  await page.goto("/painel/atendimento");
  await page.getByText("Maria Teste").first().click();
  await page.getByRole("button", { name: /Devolver/ }).click();
  await expect(
    page.getByRole("button", { name: "Assumir conversa" }),
  ).toBeVisible();
});

test("celular: nenhuma tela rola para o lado", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await login(page, "dona@teste.local");
  for (const path of ["/", "/planos", "/termos", ...PANEL]) {
    await page.goto(path);
    await page.waitForLoadState("load");
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow, `${path}: rolagem lateral`).toBeLessThanOrEqual(1);
  }
  await context.close();
});
