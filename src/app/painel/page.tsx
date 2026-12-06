"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Cabecalho } from "@/components/Cabecalho";
import { SeloDemonstracao } from "@/components/SeloDemonstracao";

type Estado = "aguardando" | "tocando" | "atendida" | "autorizada" | "recusada";

const CHAMADA_EXEMPLO = {
  nome: "Roberto Alves",
  empresa: "Cimentos Vale",
  telefone: "(11) 98888-1234",
  motivo: "Entrega de 20 sacos de cimento, nota 4512",
  setor: "Almoxarifado",
};

export default function Painel() {
  const [estado, setEstado] = useState<Estado>("aguardando");

  useEffect(() => {
    if (estado !== "aguardando") return;
    const temporizador = setTimeout(() => setEstado("tocando"), 2000);
    return () => clearTimeout(temporizador);
  }, [estado]);

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-5 py-8">
      <Cabecalho
        titulo="Painel do almoxarife"
        subtitulo="É esta tela que abre no celular de quem foi chamado."
        voltarPara="/"
      />

      {estado === "aguardando" && (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
          <p className="text-base font-medium text-foreground/70">
            Nenhuma chamada no momento.
          </p>
          <p className="text-sm text-foreground/50">
            Uma chamada de exemplo vai chegar em instantes.
          </p>
        </div>
      )}

      {(estado === "tocando" || estado === "atendida") && (
        <section className="flex flex-col gap-5">
          <div className="rounded-2xl border border-black/10 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-widest text-brand">
              {estado === "tocando"
                ? "Chamando você"
                : "Chamada em andamento"}
            </p>
            <h2 className="mt-2 text-xl font-semibold">
              {CHAMADA_EXEMPLO.nome}
            </h2>
            <p className="text-base text-foreground/70">
              {CHAMADA_EXEMPLO.empresa}
            </p>
            <p className="mt-3 border-t border-black/10 pt-3 text-base">
              {CHAMADA_EXEMPLO.motivo}
            </p>
            <p className="mt-1 text-sm text-foreground/55">
              {CHAMADA_EXEMPLO.telefone} · portaria principal
            </p>
          </div>

          {estado === "tocando" ? (
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setEstado("atendida")}
                className="w-full rounded-xl bg-emerald-600 px-5 py-4 text-base font-semibold text-white shadow-sm transition active:scale-[0.99]"
              >
                Atender
              </button>
              <button
                type="button"
                onClick={() => setEstado("recusada")}
                className="w-full rounded-xl border border-black/15 bg-white px-5 py-4 text-base font-semibold text-foreground/70 transition active:scale-[0.99]"
              >
                Agora não posso
              </button>
            </div>
          ) : (
            <>
              <div className="flex aspect-[4/3] flex-col items-center justify-center gap-2 rounded-2xl bg-foreground/80 px-6 text-center text-white">
                <span className="text-sm font-semibold uppercase tracking-widest text-white/60">
                  Vídeo do visitante
                </span>
                <p className="text-sm text-white/75">
                  Você vê e ouve quem está no portão. Ele não te vê.
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => setEstado("autorizada")}
                  className="w-full rounded-xl bg-emerald-600 px-5 py-4 text-base font-semibold text-white shadow-sm transition active:scale-[0.99]"
                >
                  Autorizar entrada e abrir portão
                </button>
                <button
                  type="button"
                  onClick={() => setEstado("recusada")}
                  className="w-full rounded-xl border border-red-300 bg-white px-5 py-4 text-base font-semibold text-red-700 transition active:scale-[0.99]"
                >
                  Recusar entrada
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {(estado === "autorizada" || estado === "recusada") && (
        <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
          <span
            className={`flex h-20 w-20 items-center justify-center rounded-full text-4xl font-bold text-white ${
              estado === "autorizada" ? "bg-emerald-600" : "bg-red-600"
            }`}
          >
            {estado === "autorizada" ? "✓" : "✕"}
          </span>
          <div aria-live="polite">
            <h2 className="text-2xl font-semibold tracking-tight">
              {estado === "autorizada"
                ? "Entrada autorizada"
                : "Entrada recusada"}
            </h2>
            <p className="mt-2 text-base text-foreground/70">
              {estado === "autorizada"
                ? `${CHAMADA_EXEMPLO.nome} foi liberado e o portão recebeu o comando de abrir.`
                : `${CHAMADA_EXEMPLO.nome} foi avisado de que a entrada não foi liberada.`}
            </p>
          </div>
          <p className="text-sm text-foreground/55">
            O registro fica salvo com data, hora, motivo e quem autorizou.
          </p>
          <button
            type="button"
            onClick={() => setEstado("aguardando")}
            className="w-full rounded-xl bg-brand px-5 py-4 text-base font-semibold text-white shadow-sm transition active:scale-[0.99]"
          >
            Voltar para o painel
          </button>
        </div>
      )}

      <div className="mt-auto flex flex-col gap-3">
        <SeloDemonstracao texto="a chamada é de exemplo e aparece sozinha. Ainda não existe aviso no celular nem vídeo de verdade." />
        <Link
          href="/visitante"
          className="text-center text-sm font-medium text-foreground/60 underline decoration-dotted"
        >
          Ver o lado do visitante
        </Link>
      </div>
    </main>
  );
}
