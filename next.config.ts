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

/**
 * O modo demonstração está ligado nesta publicação?
 *
 * O que ele é: telas que FINGEM funcionar para dar de ver o desenho. A de
 * /funcionario é a pior delas — qualquer matrícula com 4 dígitos mostrava
 * "Entrada liberada". Em teste, é útil. No endereço de verdade, colado num
 * QR no portão, é uma tela que ensina a obra inteira a confiar numa
 * liberação que não existe, e que não registra passagem nenhuma.
 *
 * A regra: ligado em tudo, MENOS na publicação de produção da Vercel. Dá
 * para forçar nos dois sentidos com `PORTALANZA_DEMONSTRACAO` = 1 ou 0 —
 * serve para conferir em pré-visualização como a obra vai ver.
 *
 * Lido na hora de compilar, como a versão: é constante da publicação, não
 * coisa que muda em execução. A regra do projeto de ler variável por função
 * (`ler(nome)`) vale para o que a Vercel pode trocar sem publicar de novo.
 */
const forcado = process.env.PORTALANZA_DEMONSTRACAO?.trim();
const demonstracao =
  forcado === "1" ? true
  : forcado === "0" ? false
  : process.env.VERCEL_ENV !== "production";

const nextConfig: NextConfig = {
  /* config options here */
  env: {
    NEXT_PUBLIC_VERSAO: versao,
    NEXT_PUBLIC_MODO_DEMONSTRACAO: demonstracao ? "1" : "0",
  },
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
