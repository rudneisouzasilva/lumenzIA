import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  ADMIN_AREA_IDS,
  areaLabel,
  firstAllowedHref,
  isAdminArea,
} from "@/lib/admin/areas";

describe("abas do admin", () => {
  it("quem cai numa aba sem acesso vai para a primeira que pode abrir", () => {
    expect(firstAllowedHref(["faturamento"])).toBe("/admin/faturamento");
    expect(firstAllowedHref(["auditoria", "planos"])).toBe("/admin/planos");
    expect(firstAllowedHref(["clientes", "equipe"])).toBe("/admin");
    expect(firstAllowedHref(["equipe"])).toBe("/admin/equipe");
    expect(firstAllowedHref([])).toBeNull();
  });

  it("a aba de equipe nunca aparece entre as que podem ser liberadas", () => {
    expect(ADMIN_AREA_IDS).not.toContain("equipe");
    expect(isAdminArea("equipe")).toBe(false);
    expect(isAdminArea("tudo")).toBe(false);
    expect(isAdminArea("faturamento")).toBe(true);
    expect(areaLabel("equipe")).toBe("Quem acessa");
  });

  it("a lista de abas é a mesma no site e no banco", () => {
    const sql = readFileSync(
      "supabase/migrations/20261130000043_admin_team_access.sql",
      "utf8",
    );
    const lists = [...sql.matchAll(/array\[('clientes'[^\]]*)\]/g)].map((m) =>
      m[1]
        .split(",")
        .map((s) => s.trim().replace(/'/g, ""))
        .filter((s) => s !== "equipe"),
    );
    expect(lists.length).toBeGreaterThanOrEqual(3);
    for (const list of lists) expect(list).toEqual(ADMIN_AREA_IDS);
  });
});
