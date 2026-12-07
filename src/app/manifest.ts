import type { MetadataRoute } from "next";

/**
 * Torna o site instalável na tela de início do celular.
 * É o passo intermediário antes do aplicativo Android nativo: dá ícone,
 * nome e tela cheia sem barra do navegador, mas ainda não toca como ligação.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Portalanza — Portaria da obra",
    short_name: "Portalanza",
    description:
      "Entrada da obra sem porteiro: o visitante chama direto quem precisa falar.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#eef0f4",
    theme_color: "#0d4ea6",
    lang: "pt-BR",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icone-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icone-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icone-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
