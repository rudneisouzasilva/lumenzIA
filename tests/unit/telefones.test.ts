import { describe, expect, it } from "vitest";

import { maskBrPhone } from "@/components/auth/phone-field";
import { formatPhone, normalizePhone, normalizeTypedPhone } from "@/lib/format";
import { splitPhone } from "@/lib/phone-countries";

describe("telefone das pessoas cadastradas", () => {
  it("mostra +55 (DDD) número", () => {
    expect(formatPhone("5513997033517")).toBe("+55 (13) 99703-3517");
    expect(formatPhone("554333334444")).toBe("+55 (43) 3333-4444");
    expect(formatPhone("15551234567")).toBe("+15551234567");
  });

  it("salva com o código do país escolhido", () => {
    expect(normalizeTypedPhone("+55 (13) 99703-3517")).toBe("5513997033517");
    expect(normalizeTypedPhone("+55 (43) 3333-4444")).toBe("554333334444");
    expect(normalizeTypedPhone("+1 555 123-4567")).toBe("15551234567");
    expect(normalizeTypedPhone("+351 912 345 678")).toBe("351912345678");
    // Sem a escolha do país (formato antigo): Brasil.
    expect(normalizeTypedPhone("(13) 99703-3517")).toBe("5513997033517");
  });

  it("recusa número incompleto", () => {
    expect(normalizeTypedPhone("+55 (13) 9970")).toBeNull();
    expect(normalizeTypedPhone("+55 (13) 99703-35171")).toBeNull();
    expect(normalizeTypedPhone("+1 555")).toBeNull();
    expect(normalizeTypedPhone("")).toBeNull();
  });

  it("separa o número salvo em país e número para editar", () => {
    expect(splitPhone("5513997033517")).toMatchObject({
      country: { iso: "BR" },
      local: "13997033517",
    });
    expect(splitPhone("5591988887777").country.iso).toBe("BR");
    expect(splitPhone("351912345678")).toMatchObject({
      country: { iso: "PT" },
      local: "912345678",
    });
    expect(splitPhone("15551234567").country.iso).toBe("US");
    expect(splitPhone("").country.iso).toBe("BR");
  });

  it("número que o paciente passa no Instagram", () => {
    // Sem "+": Brasil.
    expect(normalizePhone("13 99703-3517")).toBe("5513997033517");
    // Com "+": já vem com o código do país (EUA não vira DDD 13).
    expect(normalizePhone("+1 305 555-1234")).toBe("13055551234");
    expect(normalizePhone("+351 912 345 678")).toBe("351912345678");
    expect(normalizePhone("00351 912 345 678")).toBe("351912345678");
    expect(normalizePhone("+55 (13) 99703-3517")).toBe("5513997033517");
    expect(normalizePhone("+12")).toBeNull();
  });

  it("máscara do Brasil enquanto digita", () => {
    expect(maskBrPhone("13997033517")).toBe("(13) 99703-3517");
    expect(maskBrPhone("4333334444")).toBe("(43) 3333-4444");
  });
});
