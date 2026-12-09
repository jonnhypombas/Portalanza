"use client";

import { useEffect, useRef, useState } from "react";

/**
 * O desafio do Cloudflare Turnstile na tela do visitante.
 *
 * A chave do site é pública de propósito — é ela que vai no HTML. O segredo
 * fica no servidor, em /api/chamar, que é quem confere o desafio com a
 * Cloudflare. Sem `NEXT_PUBLIC_TURNSTILE_SITE_KEY` configurada, este
 * componente não desenha nada e avisa "nem tentou": o site continua
 * funcionando igual, sem o desafio. Mesmo padrão das credenciais do
 * retransmissor de voz em /api/turn.
 *
 * ESCRITO COM `process.env` NO TOPO DE PROPÓSITO. Nos arquivos de servidor
 * as variáveis são lidas dentro da função, por nome, para a Vercel poder
 * trocar o valor sem publicar de novo. Aqui é o contrário: o código roda no
 * navegador, onde não existe `process.env` nenhum, e o valor TEM de ser
 * gravado no momento do build. Igual a `NEXT_PUBLIC_VERSAO` no painel.
 */
const CHAVE_DO_SITE = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";

/** Está configurado neste site? */
export const turnstileLigado = Boolean(CHAVE_DO_SITE);

/**
 * - `desligado`: não há chave; o desafio não existe neste site.
 * - `esperando`: carregando o script ou aguardando a pessoa.
 * - `ok`: tem ficha para mandar.
 * - `indisponivel`: o script da Cloudflare não carregou, ou o desafio deu
 *   erro. A chamada segue sem ficha — ver o comentário em /api/chamar.
 */
export type EstadoTurnstile = "desligado" | "esperando" | "ok" | "indisponivel";

/** Quanto se espera pelo script antes de desistir e deixar chamar. */
const ESPERA_PELO_SCRIPT = 8000;

type Opcoes = {
  sitekey: string;
  action?: string;
  callback?: (ficha: string) => void;
  "expired-callback"?: () => void;
  "error-callback"?: () => void;
};

declare global {
  interface Window {
    turnstile?: {
      render: (onde: HTMLElement, opcoes: Opcoes) => string | undefined;
      remove: (id: string) => void;
    };
  }
}

let carregando: Promise<void> | null = null;

function carregarScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("sem janela"));
  if (window.turnstile) return Promise.resolve();
  if (carregando) return carregando;

  carregando = new Promise<void>((resolver, recusar) => {
    const script = document.createElement("script");
    script.src =
      "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = () => resolver();
    script.onerror = () => {
      // Deixa tentar de novo numa próxima chamada: no 4G da obra, uma falha
      // de rede agora não quer dizer falha para sempre.
      carregando = null;
      recusar(new Error("turnstile não carregou"));
    };
    document.head.appendChild(script);
  });

  return carregando;
}

export function Turnstile({
  aoMudar,
}: {
  /** Recebe a ficha e o estado a cada mudança. Ficha vazia = sem ficha. */
  aoMudar: (ficha: string, estado: EstadoTurnstile) => void;
}) {
  const caixa = useRef<HTMLDivElement | null>(null);
  const [falhou, setFalhou] = useState(false);

  /*
   * O aviso fica numa `ref` para o efeito de baixo poder rodar UMA vez.
   * Se ele dependesse de `aoMudar`, que a página recria a cada desenho, o
   * desafio seria destruído e montado de novo sem parar — e a pessoa nunca
   * conseguiria resolvê-lo.
   *
   * E a `ref` é atualizada em efeito, não no corpo do componente: escrever
   * numa ref durante o desenho é o que o React proíbe, porque um desenho
   * descartado deixaria a ref apontando para uma função que nunca valeu.
   */
  const avisar = useRef(aoMudar);
  useEffect(() => {
    avisar.current = aoMudar;
  }, [aoMudar]);

  useEffect(() => {
    if (!CHAVE_DO_SITE) {
      avisar.current("", "desligado");
      return;
    }

    let vivo = true;
    let widget: string | undefined;

    // Se o script demora demais, a pessoa está parada no portão esperando
    // um desafio da Cloudflare para poder tocar a campainha. Não vale: passa
    // a "indisponível" e deixa chamar.
    const prazo = window.setTimeout(() => {
      if (!vivo || widget) return;
      setFalhou(true);
      avisar.current("", "indisponivel");
    }, ESPERA_PELO_SCRIPT);

    carregarScript()
      .then(() => {
        if (!vivo || !caixa.current) return;
        widget = window.turnstile?.render(caixa.current, {
          sitekey: CHAVE_DO_SITE,
          action: "chamar",
          callback: (ficha: string) => avisar.current(ficha, "ok"),
          "expired-callback": () => avisar.current("", "esperando"),
          "error-callback": () => {
            setFalhou(true);
            avisar.current("", "indisponivel");
          },
        });
        if (!widget) {
          setFalhou(true);
          avisar.current("", "indisponivel");
        }
      })
      .catch(() => {
        if (!vivo) return;
        setFalhou(true);
        avisar.current("", "indisponivel");
      });

    return () => {
      vivo = false;
      window.clearTimeout(prazo);
      if (widget) window.turnstile?.remove(widget);
    };
  }, []);

  if (!CHAVE_DO_SITE || falhou) return null;

  // `min-h` para a tela não pular quando o desafio aparece — a pessoa está
  // com o dedo indo para o botão logo abaixo.
  return <div ref={caixa} className="min-h-[65px]" />;
}
