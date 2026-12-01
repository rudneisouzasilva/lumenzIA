/**
 * Abas do /admin e quem pode abrir cada uma. A mesma lista existe no banco
 * (profiles.admin_areas, migração 0043), que é quem de fato barra o acesso; aqui ela serve para
 * montar o menu, a tela de Equipe e mandar cada página conferir a sua aba.
 */
export const ADMIN_AREAS = [
  {
    id: "clientes",
    label: "Clientes",
    href: "/admin",
    hint: "Lista de clínicas e a ficha de cada uma (dona, plano, WhatsApp, agenda, notas). Não vê conversas nem dados de pacientes.",
  },
  {
    id: "vendas",
    label: "Vendas",
    href: "/admin/vendas",
    hint: "Quem se cadastrou e não assinou, cortesias e cancelamentos, com responsável, próximo contato e quem vendeu. Também cria cupons (desconto ou cortesia por código) dentro da margem. Não vê dados de pacientes.",
  },
  {
    id: "apresentacao",
    label: "Apresentação",
    href: "/admin/apresentacao",
    hint: "Passeio pelo painel para mostrar a LumenzIA a uma clínica. Não mostra dados de clientes.",
  },
  {
    id: "faturamento",
    label: "Faturamento",
    href: "/admin/faturamento",
    hint: "Assinaturas e pagamentos de todas as clínicas.",
  },
  {
    id: "planos",
    label: "Planos",
    href: "/admin/planos",
    hint: "Muda preço, cota e se o plano aparece no site.",
  },
  {
    id: "cortesias",
    label: "Cortesias",
    href: "/admin/cupons",
    hint: "Dá dias grátis direto para uma clínica, sem limite (na aba Cupons e cortesias).",
  },
  {
    id: "avisos",
    label: "Avisos de erro",
    href: "/admin/avisos",
    hint: "Histórico dos erros do sistema. Quem tem esta aba também recebe os avisos por e-mail.",
  },
  {
    id: "auditoria",
    label: "Auditoria",
    href: "/admin/auditoria",
    hint: "Tudo o que a equipe fez no admin.",
  },
  {
    id: "lancamento",
    label: "Lançamento",
    href: "/admin/lancamento",
    hint: "Checagens técnicas do sistema (chaves, tarefas automáticas).",
  },
] as const;

export type AdminArea = (typeof ADMIN_AREAS)[number]["id"];
/** 'equipe' é a aba de gerenciar quem entra no admin: só do dono principal, nunca é liberada. */
export type AdminSection = AdminArea | "equipe";

/** Abas de quem cuida da parte comercial (botão "Vendedor" na tela Quem acessa). */
export const SELLER_AREAS: AdminArea[] = ["vendas", "apresentacao"];

export const ADMIN_AREA_IDS = ADMIN_AREAS.map((a) => a.id) as AdminArea[];

export function isAdminArea(value: unknown): value is AdminArea {
  return (
    typeof value === "string" &&
    (ADMIN_AREA_IDS as readonly string[]).includes(value)
  );
}

export function areaLabel(id: string) {
  if (id === "equipe") return "Quem acessa";
  return ADMIN_AREAS.find((a) => a.id === id)?.label ?? id;
}

/** Primeira aba que a pessoa pode abrir (para onde vai quem cai numa aba sem acesso). */
export function firstAllowedHref(areas: readonly string[]) {
  const first = ADMIN_AREAS.find((a) => areas.includes(a.id));
  if (first) return first.href;
  return areas.includes("equipe") ? "/admin/equipe" : null;
}
