"use client";

/**
 * O que a tela mostra quando o microfone não vem.
 *
 * Os passos para liberar o microfone de uma vez são diferentes em cada
 * celular, e dizer "autorize nas configurações do navegador" não ajuda
 * ninguém na portaria de uma obra. Então aqui a gente descobre o aparelho e
 * mostra só o caminho dele, com os nomes dos botões como aparecem na tela.
 */

import { useSyncExternalStore } from "react";
import { Share, SquarePlus } from "lucide-react";
import type { MotivoMicrofone } from "@/lib/chamada";

type Aparelho = "iphone" | "android" | "outro";

function descobrirAparelho(): Aparelho {
  if (typeof navigator === "undefined") return "outro";
  const agente = navigator.userAgent;
  // iPad novo se anuncia como Mac; o toque na tela é o que o denuncia.
  const iPadDisfarcado =
    /Macintosh/.test(agente) && navigator.maxTouchPoints > 1;
  if (/iPhone|iPad|iPod/.test(agente) || iPadDisfarcado) return "iphone";
  if (/Android/.test(agente)) return "android";
  return "outro";
}

/**
 * Lê uma informação do aparelho sem quebrar a hidratação.
 *
 * O servidor não tem aparelho nenhum, então ele responde o valor neutro e o
 * celular corrige depois de carregar. É para isto que serve o
 * `useSyncExternalStore`: nada aqui muda com o tempo, só difere entre os
 * dois lados.
 */
function naoMuda() {
  return () => {};
}

// Estes dois nomes estão em inglês de propósito: o ESLint do React só
// reconhece um hook se o nome começar com "use", e recusa "usarAparelho".
function useAparelho(): Aparelho {
  return useSyncExternalStore(naoMuda, descobrirAparelho, () => "outro");
}

function useInstalado(): boolean {
  return useSyncExternalStore(naoMuda, instalado, () => true);
}

function instalado(): boolean {
  if (typeof window === "undefined") return false;
  const comoApp = window.matchMedia?.("(display-mode: standalone)").matches;
  const noIphone = (navigator as Navigator & { standalone?: boolean })
    .standalone;
  return Boolean(comoApp || noIphone);
}

/** A frase curta de cada motivo, para o aviso vermelho da tela. */
export function recadoDoMicrofone(motivo: MotivoMicrofone): string {
  switch (motivo) {
    case "negado":
      return "O microfone está bloqueado para este site. Veja abaixo como liberar.";
    case "sem-aparelho":
      return "Este aparelho não tem microfone, ou o navegador não achou nenhum. Se houver um fone de ouvido conectado, tire e tente de novo.";
    case "ocupado":
      return "Outro aplicativo está usando o microfone. Encerre a ligação ou a gravação que estiver aberta e tente de novo.";
    case "indisponivel":
      return "Este navegador não dá acesso ao microfone. Abra o site pelo Safari (iPhone) ou pelo Chrome (Android), e confira se o endereço começa com https.";
    default:
      return "Não foi possível ligar o microfone. Feche a página, abra de novo e tente mais uma vez.";
  }
}

const passos: Record<Aparelho, { titulo: string; itens: string[] }> = {
  iphone: {
    titulo: "No iPhone (Safari)",
    itens: [
      'Toque no "aA" ou no ícone de páginas, do lado esquerdo do endereço, lá em cima.',
      'Toque em "Configurações do Site".',
      'Em "Microfone", escolha "Permitir".',
      'Se não aparecer essa opção: Ajustes → Safari → Microfone → "Permitir".',
    ],
  },
  android: {
    titulo: "No Android (Chrome)",
    itens: [
      "Toque no cadeado, ao lado do endereço do site.",
      'Toque em "Permissões" ou "Configurações do site".',
      'Em "Microfone", escolha "Permitir".',
    ],
  },
  outro: {
    titulo: "No computador",
    itens: [
      "Clique no cadeado, ao lado do endereço do site.",
      'Ligue a chave do "Microfone".',
      "Recarregue a página.",
    ],
  },
};

/** Os passos para liberar o microfone neste aparelho. */
export function ComoAutorizar() {
  const aparelho = useAparelho();
  const caminho = passos[aparelho];

  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-black/[0.04] px-4 py-4">
      <p className="text-sm font-bold tracking-tight">{caminho.titulo}</p>
      <ol className="flex flex-col gap-2 text-sm leading-relaxed text-suave">
        {caminho.itens.map((item, indice) => (
          <li key={item} className="flex gap-2.5">
            <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand text-[0.65rem] font-bold text-white">
              {indice + 1}
            </span>
            {item}
          </li>
        ))}
      </ol>
      <DicaDeInstalar />
    </div>
  );
}

/**
 * O jeito definitivo de não ser perguntado de novo.
 *
 * Aberto como site, o Safari pode voltar a perguntar a cada vez que a pessoa
 * fecha tudo. Instalado na tela de início, o iPhone guarda a autorização e
 * não pergunta mais — e de quebra o Portalanza abre sem a barra do navegador,
 * com um ícone próprio.
 */
export function DicaDeInstalar() {
  const aparelho = useAparelho();
  const jaInstalado = useInstalado();

  // Já instalado na tela de início: não há nada a sugerir.
  if (jaInstalado || aparelho === "outro") return null;

  return (
    <div className="flex gap-3 rounded-2xl bg-brand-claro px-4 py-3.5 text-sm leading-relaxed text-brand-dark ring-1 ring-inset ring-brand/15">
      <span className="mt-0.5 shrink-0" aria-hidden>
        {aparelho === "iphone" ? (
          <Share size={17} strokeWidth={2.3} />
        ) : (
          <SquarePlus size={17} strokeWidth={2.3} />
        )}
      </span>
      <span>
        <strong className="font-semibold">
          Para não ter que autorizar nunca mais:
        </strong>{" "}
        {aparelho === "iphone"
          ? 'toque no botão de compartilhar (o quadrado com a flecha para cima) e em "Adicionar à Tela de Início". Abrindo por esse ícone, o iPhone guarda a autorização do microfone de vez.'
          : 'abra o menu dos três pontinhos e toque em "Instalar aplicativo" ou "Adicionar à tela inicial". Abrindo por esse ícone, o celular guarda a autorização do microfone de vez.'}
      </span>
    </div>
  );
}
