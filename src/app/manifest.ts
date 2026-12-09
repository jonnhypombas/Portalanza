import type { MetadataRoute } from "next";

/**
 * Torna o site instalável na tela de início do celular.
 *
 * NÃO É SÓ APARÊNCIA. Dá ícone, nome e tela cheia sem barra do navegador —
 * mas no iPhone este arquivo é o que destrava os avisos: a Apple não manda
 * notificação para site aberto em aba, só para site instalado na tela de
 * início, e "instalado" quer dizer com manifesto e `display: standalone`.
 * Sem isto, nada em src/lib/avisos.ts funciona no iPhone.
 *
 * O que continua fora de alcance é tocar como uma ligação: som próprio,
 * toque contínuo, tela cheia de "chamada recebida". Isso o iPhone reserva a
 * aplicativo nativo, e manifesto nenhum muda.
 *
 * `start_url` é a raiz, e não /painel, porque o mesmo site atende o
 * visitante no portão. Quem já está logado é levado ao painel assim que
 * abre — ver src/components/AtalhoDoPainel.tsx.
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
    background_color: "#eef1f0",
    theme_color: "#204f50",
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
