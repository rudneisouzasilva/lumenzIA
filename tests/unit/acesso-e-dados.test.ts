import { describe, expect, it } from "vitest";

import { csvCell, parseCsv, toCsv } from "@/lib/csv";
import { areaForPath, canAccess, toAccess } from "@/lib/painel/areas";
import { safeNextPath } from "@/lib/safe-path";

describe("o que cada pessoa da equipe pode abrir", () => {
  it("a dona abre tudo; a equipe só as áreas liberadas", () => {
    const dona = toAccess("owner", ["conversas"]);
    const equipe = toAccess("staff", ["conversas", "funil"]);
    expect(canAccess(dona, "relatorios")).toBe(true);
    expect(canAccess(equipe, "conversas")).toBe(true);
    expect(canAccess(equipe, "relatorios")).toBe(false);
    expect(canAccess(equipe, "whatsapp")).toBe(false);
  });

  it("nomes desconhecidos na lista gravada não liberam nada", () => {
    const equipe = toAccess("staff", ["admin", "tudo", "conversas"]);
    expect(equipe.areas).toEqual(["conversas"]);
  });

  it("cada tela cai na área certa, inclusive as telas de dentro", () => {
    expect(areaForPath("/painel/atendimento")).toBe("conversas");
    expect(areaForPath("/painel/atendimento/123")).toBe("conversas");
    expect(areaForPath("/painel/oportunidades")).toBe("funil");
    expect(areaForPath("/painel/analise")).toBe("relatorios");
    // Sem confundir telas com nome parecido.
    expect(areaForPath("/painel/atendimentos-falsos")).toBeNull();
    expect(areaForPath("/painel")).toBeNull();
  });
});

describe("redirecionamento depois do login", () => {
  it("só aceita endereços do próprio site", () => {
    expect(safeNextPath("/painel/funil")).toBe("/painel/funil");
    for (const bad of [
      "https://golpe.com",
      "//golpe.com",
      "/\\golpe.com",
      "javascript:alert(1)",
      "",
      undefined,
      42,
    ]) {
      expect(safeNextPath(bad)).toBe("/painel");
    }
  });
});

describe("planilhas exportadas", () => {
  it("texto que o Excel rodaria como fórmula ganha apóstrofo", () => {
    expect(csvCell('=HYPERLINK("http://golpe")')).toBe(
      '"\'=HYPERLINK(""http://golpe"")"',
    );
    expect(csvCell("+5541999")).toBe("'+5541999");
    expect(csvCell("-1")).toBe("'-1");
    expect(csvCell("@SOMA(A1)")).toBe("'@SOMA(A1)");
    // Usuário do Instagram e números continuam como estão.
    expect(csvCell("@fulana.silva")).toBe("@fulana.silva");
    expect(csvCell(-1)).toBe("-1");
  });

  it("ida e volta: o que sai na exportação volta igual na importação", () => {
    const rows = [
      ["Ana; Maria", "linha 1\nlinha 2", 'diz "oi"'],
      ["João", "", "ok"],
    ];
    const csv = toCsv(["nome", "nota", "obs"], rows);
    expect(parseCsv(csv)).toEqual([["nome", "nota", "obs"], ...rows]);
  });
});
