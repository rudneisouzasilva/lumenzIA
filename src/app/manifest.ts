import type { MetadataRoute } from "next";

/** O painel pode ser instalado como app no celular e no computador. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "LumenzIA",
    short_name: "LumenzIA",
    description: "Painel da assistente de WhatsApp e Instagram da clínica.",
    start_url: "/painel",
    scope: "/",
    display: "standalone",
    background_color: "#faf8ff",
    theme_color: "#7c3aed",
    lang: "pt-BR",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
