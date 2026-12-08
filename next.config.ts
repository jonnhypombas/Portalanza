import type { NextConfig } from "next";

/**
 * Qual publicação está rodando, para dar de ver no rodapé do painel.
 *
 * O painel pode estar instalado na tela inicial do celular, e um app desses
 * fica dias aberto sem rebuscar o código. Quando a portaria diz "função
 * nova não funciona", a primeira pergunta é se aquele aparelho está no
 * código novo — e sem isto aqui não há como saber olhando.
 *
 * Na Vercel sai o começo do identificador do commit; fora dela, a data e
 * hora da compilação. Isto é lido na HORA DE COMPILAR, de propósito: a
 * regra do projeto de ler variáveis por função (`ler(nome)`) vale para o
 * que muda em execução, e aqui queremos justamente o valor congelado.
 */
const versao =
  process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ||
  new Date().toISOString().slice(0, 16).replace("T", " ");

const nextConfig: NextConfig = {
  /* config options here */
  env: { NEXT_PUBLIC_VERSAO: versao },
  cacheComponents: true,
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
