"use client";

/**
 * O cartão que liga os avisos no celular, no painel do funcionário.
 *
 * Por que um cartão e não ligar sozinho: o pedido de permissão do iPhone só
 * aparece em resposta a um toque da pessoa. Chamado ao abrir a tela, ele é
 * descartado em silêncio — e pior, gasta a única chance: negado uma vez, o
 * iPhone não pergunta mais, e só volta pelos Ajustes do aparelho.
 *
 * Cada estado tem um texto próprio porque cada um tem uma saída própria. O
 * caso que mais importa é o `instalar-primeiro`: no Safari em aba, o iPhone
 * não dá notificação a site nenhum, e a saída é adicionar à tela de início.
 * Dizer "não suportado" ali seria mentira, e mentira que faz a pessoa
 * desistir de algo que funciona.
 */

import { useCallback, useEffect, useState } from "react";
import { BellOff, BellRing, Share } from "lucide-react";
import { Aviso, Botao } from "@/components/ui";
import {
  desligarAvisos,
  estadoDosAvisos,
  ligarAvisos,
  reconfirmarAvisos,
  type EstadoAvisos,
} from "@/lib/avisos";

export function Avisos() {
  // Null enquanto não se sabe: melhor não mostrar nada do que piscar o
  // cartão errado por um instante.
  const [estado, setEstado] = useState<EstadoAvisos | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let valendo = true;
    void (async () => {
      const atual = await estadoDosAvisos();
      if (!valendo) return;
      setEstado(atual);
      // Já ligado: reconfirma a assinatura no banco. O endereço do aparelho
      // muda sozinho de vez em quando, e abrir o painel é a única hora em
      // que dá para avisar o banco — ver `reconfirmarAvisos`.
      if (atual === "ligado") await reconfirmarAvisos();
    })();
    return () => {
      valendo = false;
    };
  }, []);

  const ligar = useCallback(async () => {
    setOcupado(true);
    setEstado(await ligarAvisos());
    setOcupado(false);
  }, []);

  const desligar = useCallback(async () => {
    setOcupado(true);
    setEstado(await desligarAvisos());
    setOcupado(false);
  }, []);

  if (estado === null) return null;

  if (estado === "ligado") {
    return (
      <div className="flex items-center gap-3 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900 ring-1 ring-inset ring-emerald-600/20">
        <BellRing size={18} aria-hidden className="shrink-0" />
        <span className="min-w-0 flex-1 leading-snug">
          Avisos ligados neste celular.
          <span className="mt-0.5 block text-xs text-emerald-900/70">
            Chega aviso com som mesmo com o Portalanza fechado. Não toca
            contínuo como uma ligação — isso o iPhone não deixa um site fazer.
          </span>
        </span>
        <button
          type="button"
          onClick={() => void desligar()}
          disabled={ocupado}
          className="shrink-0 text-xs font-semibold underline decoration-dotted underline-offset-4 disabled:opacity-50"
        >
          Desligar
        </button>
      </div>
    );
  }

  if (estado === "instalar-primeiro") {
    return (
      <Aviso tom="alerta" titulo="Para receber chamada com o app fechado:">
        adicione o Portalanza à tela de início e abra por lá. No Safari, toque
        em <Share size={14} aria-label="Compartilhar" className="inline" />{" "}
        Compartilhar → <strong>Adicionar à Tela de Início</strong>. O iPhone não
        dá aviso a site aberto em aba — só ao que está na tela de início.
      </Aviso>
    );
  }

  if (estado === "negado") {
    return (
      <Aviso tom="alerta" titulo="Os avisos estão bloqueados neste celular.">
        Para liberar: Ajustes do celular → Portalanza → Notificações. O iPhone
        só pergunta uma vez; depois de recusado, muda apenas por ali.
      </Aviso>
    );
  }

  if (estado === "sem-chave") {
    return (
      <Aviso tom="erro" titulo="Avisos não configurados neste site.">
        Falta a chave dos avisos na publicação. Não é problema do seu celular.
      </Aviso>
    );
  }

  if (estado === "sem-suporte") {
    return (
      <div className="flex items-start gap-3 px-1 text-xs leading-relaxed text-suave">
        <BellOff size={15} aria-hidden className="mt-0.5 shrink-0" />
        Este navegador não avisa com o aplicativo fechado. Deixe o painel
        aberto para receber as chamadas.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-3xl bg-superficie p-5 shadow-cartao ring-1 ring-inset ring-black/[0.06]">
      <div className="flex items-start gap-3.5">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-claro text-brand">
          <BellRing size={21} strokeWidth={2.2} aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="font-bold tracking-tight">Receber com o app fechado</p>
          <p className="mt-0.5 text-sm leading-snug text-suave">
            Sem isto, a chamada da portaria só toca com esta tela aberta.
          </p>
        </div>
      </div>

      {estado === "falhou" && (
        <Aviso tom="erro" role="alert">
          Não deu para ligar agora. Confira a internet e tente de novo.
        </Aviso>
      )}

      <Botao onClick={() => void ligar()} disabled={ocupado}>
        <BellRing size={18} aria-hidden />
        {ocupado ? "Ligando…" : "Ligar os avisos"}
      </Botao>
    </div>
  );
}
