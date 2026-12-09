"use client";

/**
 * O caminho curto do funcionário já logado até o painel dele.
 *
 * O APLICATIVO INSTALADO SEMPRE ABRE EM `/`. É assim que funciona um site
 * na tela de início: o ícone aponta para o endereço inicial, não para onde
 * a pessoa estava. Então quem instalou o Portalanza para receber chamadas
 * abria o ícone, caía nesta tela de "sou visitante / sou funcionário", e
 * dali o único caminho visível levava à tela de senha. Parecia ter sido
 * desconectado. Não tinha: a sessão estava guardada no celular o tempo
 * todo.
 *
 * Então são duas coisas aqui:
 *
 * 1. logado, este componente mostra um atalho para o painel. Vale no
 *    navegador também, onde um empurrão automático seria intrometido;
 * 2. logado E aberto pelo ícone da tela de início, vai direto para o
 *    painel. Quem instalou o Portalanza na tela inicial instalou para
 *    receber chamada, não para escolher de novo quem é a cada vez.
 *
 * O empurrão é UMA VEZ por abertura, guardado em `sessionStorage` (que
 * morre quando o aplicativo fecha). Sem isso não haveria como chegar a esta
 * tela estando logado: voltar para cá traria o empurrão de novo, e o
 * Marcelo não conseguiria mais mostrar a tela do visitante pelo aplicativo.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronRight, LayoutDashboard } from "lucide-react";
import { abertoComoAplicativo } from "@/lib/avisos";
import { temSessao } from "@/lib/portaria";

const CHAVE = "portalanza.painel-ja-aberto";

function jaEmpurrouNestaAbertura(): boolean {
  try {
    if (sessionStorage.getItem(CHAVE)) return true;
    sessionStorage.setItem(CHAVE, "1");
    return false;
  } catch {
    // Safari privado recusa. Sem memória, não empurra: melhor exigir um
    // toque do que prender a pessoa num vai e volta.
    return true;
  }
}

export function AtalhoDoPainel() {
  const router = useRouter();
  const [logado, setLogado] = useState(false);

  useEffect(() => {
    let ativo = true;
    void (async () => {
      if (!(await temSessao())) return;
      if (!ativo) return;
      if (abertoComoAplicativo() && !jaEmpurrouNestaAbertura()) {
        router.replace("/painel");
        return;
      }
      setLogado(true);
    })();
    return () => {
      ativo = false;
    };
  }, [router]);

  if (!logado) return null;

  return (
    <Link
      href="/painel"
      className="group flex items-center gap-4 rounded-3xl bg-superficie p-5 text-left shadow-cartao ring-1 ring-inset ring-brand/20 transition duration-150 active:scale-[0.985]"
    >
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-claro text-brand">
        <LayoutDashboard size={24} strokeWidth={2.2} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-bold tracking-tight">
          Abrir meu painel
        </span>
        <span className="mt-0.5 block text-sm leading-snug text-suave">
          Você continua logado neste celular
        </span>
      </span>
      <ChevronRight
        size={22}
        aria-hidden
        className="shrink-0 text-foreground/25 transition group-hover:translate-x-0.5"
      />
    </Link>
  );
}
