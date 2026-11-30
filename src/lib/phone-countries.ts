/**
 * Países que aparecem na escolha do código do celular. O Brasil vem primeiro e é o padrão;
 * os outros, em ordem alfabética. EUA e Canadá dividem o +1.
 */
export type PhoneCountry = { iso: string; name: string; code: string };

export const DEFAULT_COUNTRY: PhoneCountry = {
  iso: "BR",
  name: "Brasil",
  code: "55",
};

export const PHONE_COUNTRIES: PhoneCountry[] = [
  DEFAULT_COUNTRY,
  { iso: "ZA", name: "África do Sul", code: "27" },
  { iso: "DE", name: "Alemanha", code: "49" },
  { iso: "AO", name: "Angola", code: "244" },
  { iso: "AR", name: "Argentina", code: "54" },
  { iso: "AU", name: "Austrália", code: "61" },
  { iso: "AT", name: "Áustria", code: "43" },
  { iso: "BE", name: "Bélgica", code: "32" },
  { iso: "BO", name: "Bolívia", code: "591" },
  { iso: "CV", name: "Cabo Verde", code: "238" },
  { iso: "CA", name: "Canadá", code: "1" },
  { iso: "CL", name: "Chile", code: "56" },
  { iso: "CN", name: "China", code: "86" },
  { iso: "CO", name: "Colômbia", code: "57" },
  { iso: "KR", name: "Coreia do Sul", code: "82" },
  { iso: "CR", name: "Costa Rica", code: "506" },
  { iso: "DK", name: "Dinamarca", code: "45" },
  { iso: "AE", name: "Emirados Árabes", code: "971" },
  { iso: "EC", name: "Equador", code: "593" },
  { iso: "ES", name: "Espanha", code: "34" },
  { iso: "US", name: "Estados Unidos", code: "1" },
  { iso: "FR", name: "França", code: "33" },
  { iso: "GW", name: "Guiné-Bissau", code: "245" },
  { iso: "NL", name: "Holanda", code: "31" },
  { iso: "IN", name: "Índia", code: "91" },
  { iso: "IE", name: "Irlanda", code: "353" },
  { iso: "IL", name: "Israel", code: "972" },
  { iso: "IT", name: "Itália", code: "39" },
  { iso: "JP", name: "Japão", code: "81" },
  { iso: "LU", name: "Luxemburgo", code: "352" },
  { iso: "MX", name: "México", code: "52" },
  { iso: "MZ", name: "Moçambique", code: "258" },
  { iso: "NO", name: "Noruega", code: "47" },
  { iso: "NZ", name: "Nova Zelândia", code: "64" },
  { iso: "PA", name: "Panamá", code: "507" },
  { iso: "PY", name: "Paraguai", code: "595" },
  { iso: "PE", name: "Peru", code: "51" },
  { iso: "PT", name: "Portugal", code: "351" },
  { iso: "GB", name: "Reino Unido", code: "44" },
  { iso: "DO", name: "República Dominicana", code: "1" },
  { iso: "ST", name: "São Tomé e Príncipe", code: "239" },
  { iso: "SE", name: "Suécia", code: "46" },
  { iso: "CH", name: "Suíça", code: "41" },
  { iso: "TL", name: "Timor-Leste", code: "670" },
  { iso: "UY", name: "Uruguai", code: "598" },
  { iso: "VE", name: "Venezuela", code: "58" },
];

/**
 * Separa um número salvo (só dígitos, com o código do país) em país e número local, para
 * preencher o campo de novo. Sem código conhecido, considera Brasil.
 */
export function splitPhone(stored: string): {
  country: PhoneCountry;
  local: string;
} {
  const digits = stored.replace(/\D/g, "");
  if (!digits) return { country: DEFAULT_COUNTRY, local: "" };
  // Código mais longo primeiro: "351..." é Portugal, não "35".
  const match = [...PHONE_COUNTRIES]
    .sort((a, b) => b.code.length - a.code.length)
    .find(
      (c) => digits.startsWith(c.code) && digits.length > c.code.length + 5,
    );
  // Quem tem +1 aparece como Estados Unidos (o mesmo código serve para o Canadá).
  const country =
    match?.code === "1"
      ? PHONE_COUNTRIES.find((c) => c.iso === "US")!
      : (match ?? DEFAULT_COUNTRY);
  return {
    country,
    local: match ? digits.slice(match.code.length) : digits,
  };
}
