import type { NextConfig } from "next";

/**
 * Cabeçalhos de segurança em todas as páginas: o site não pode ser aberto dentro de outro (evita
 * cliques enganosos no painel), o navegador não "adivinha" o tipo de arquivo, o endereço completo
 * não vaza para outros sites (o https obrigatório a Vercel já põe sozinha).
 */
const securityHeaders = [
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
  },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  experimental: {
    // Telas do painel já abertas ficam guardadas no navegador por 1 minuto: voltar a uma delas
    // é instantâneo, sem esqueleto de carregamento. Qualquer ação que salva algo (Server Action
    // com refresh/revalidatePath/updateTag) descarta essa cópia, então nada fica desatualizado
    // depois de editar. Conversas e avisos continuam ao vivo pelo Realtime.
    staleTimes: { dynamic: 60 },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
