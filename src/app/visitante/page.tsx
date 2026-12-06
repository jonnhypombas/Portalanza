"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Cabecalho } from "@/components/Cabecalho";
import { SeloDemonstracao } from "@/components/SeloDemonstracao";
import { SETORES, type Setor } from "@/lib/setores";

type Etapa = "setor" | "dados" | "chamando" | "video" | "autorizado";

const PROXIMA_ETAPA: Partial<Record<Etapa, Etapa>> = {
  chamando: "video",
  video: "autorizado",
};

const botaoPrimario =
  "w-full rounded-xl bg-brand px-5 py-4 text-base font-semibold text-white shadow-sm transition active:scale-[0.99] disabled:opacity-40";

const campo =
  "w-full rounded-xl border border-black/15 bg-white px-4 py-3.5 text-base outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20";

export default function Visitante() {
  const [etapa, setEtapa] = useState<Etapa>("setor");
  const [setor, setSetor] = useState<Setor | null>(null);
  const [nome, setNome] = useState("");
  const [empresa, setEmpresa] = useState("");
  const [telefone, setTelefone] = useState("");
  const [motivo, setMotivo] = useState("");

  // Avanço automático só para demonstrar a sequência. No sistema real,
  // quem avança é o funcionário atendendo a chamada.
  useEffect(() => {
    const destino = PROXIMA_ETAPA[etapa];
    if (!destino) return;
    const temporizador = setTimeout(() => setEtapa(destino), 3800);
    return () => clearTimeout(temporizador);
  }, [etapa]);

  function reiniciar() {
    setEtapa("setor");
    setSetor(null);
    setNome("");
    setEmpresa("");
    setTelefone("");
    setMotivo("");
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-7 px-5 py-8">
      {etapa === "setor" && (
        <>
          <Cabecalho
            titulo="Com quem você precisa falar?"
            subtitulo="Escolha o setor mais próximo do seu assunto."
            voltarPara="/"
          />
          <ul className="flex flex-col gap-3">
            {SETORES.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => {
                    setSetor(item);
                    setEtapa("dados");
                  }}
                  className="flex w-full items-center justify-between gap-4 rounded-2xl border border-black/10 bg-white px-5 py-4 text-left shadow-sm transition active:scale-[0.99]"
                >
                  <span>
                    <span className="block text-base font-semibold">
                      {item.nome}
                    </span>
                    <span className="mt-0.5 block text-sm text-foreground/60">
                      {item.descricao}
                    </span>
                  </span>
                  <span aria-hidden className="text-xl text-foreground/30">
                    →
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {etapa === "dados" && setor && (
        <>
          <Cabecalho
            titulo={`Chamar ${setor.nome}`}
            subtitulo="Esses dados aparecem no celular de quem você está chamando."
            onVoltar={() => setEtapa("setor")}
          />
          <form
            className="flex flex-col gap-4"
            onSubmit={(evento) => {
              evento.preventDefault();
              setEtapa("chamando");
            }}
          >
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Seu nome</span>
              <input
                className={campo}
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                autoComplete="name"
                required
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">
                Empresa{" "}
                <span className="font-normal text-foreground/50">
                  (se houver)
                </span>
              </span>
              <input
                className={campo}
                value={empresa}
                onChange={(e) => setEmpresa(e.target.value)}
                autoComplete="organization"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Telefone</span>
              <input
                className={campo}
                value={telefone}
                onChange={(e) => setTelefone(e.target.value)}
                inputMode="tel"
                autoComplete="tel"
                placeholder="(00) 00000-0000"
                required
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Motivo da visita</span>
              <textarea
                className={`${campo} min-h-24 resize-none`}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Ex.: entrega de 20 sacos de cimento, nota 4512"
                required
              />
            </label>

            <button type="submit" className={botaoPrimario}>
              Chamar {setor.nome}
            </button>
          </form>
        </>
      )}

      {etapa === "chamando" && setor && (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
          <span className="relative flex h-20 w-20 items-center justify-center">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand/30" />
            <span className="relative inline-flex h-16 w-16 rounded-full bg-brand" />
          </span>
          <div aria-live="polite">
            <h1 className="text-2xl font-semibold tracking-tight">
              Chamando {setor.nome}…
            </h1>
            <p className="mt-2 text-base text-foreground/70">
              O celular de quem você chamou está tocando. Aguarde no portão.
            </p>
          </div>
          <SeloDemonstracao texto="a chamada avança sozinha para você ver a sequência completa." />
        </div>
      )}

      {etapa === "video" && setor && (
        <div className="flex flex-1 flex-col gap-5">
          <Cabecalho
            titulo="Chamada atendida"
            subtitulo={`${setor.nome} está te vendo e pode falar com você.`}
          />
          <div className="flex aspect-[3/4] flex-col items-center justify-center gap-3 rounded-2xl border border-black/10 bg-foreground/5 px-6 text-center">
            <span className="text-sm font-semibold uppercase tracking-widest text-foreground/40">
              Câmera ligada
            </span>
            <p className="text-base text-foreground/70">
              Olhe para a câmera e diga o que precisa.
            </p>
            <p className="text-sm text-foreground/50">
              Você não vê a outra pessoa — só ela te vê.
            </p>
          </div>
          <SeloDemonstracao texto="a câmera ainda não está ligada de verdade nesta tela." />
        </div>
      )}

      {etapa === "autorizado" && setor && (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-emerald-600 text-4xl font-bold text-white">
            ✓
          </span>
          <div aria-live="polite">
            <h1 className="text-2xl font-semibold tracking-tight">
              Entrada autorizada
            </h1>
            <p className="mt-2 text-base text-foreground/70">
              O portão está abrindo. Dirija-se ao {setor.nome.toLowerCase()} e
              use o colete e o capacete exigidos na obra.
            </p>
          </div>
          <dl className="w-full rounded-2xl border border-black/10 bg-white px-5 py-4 text-left text-sm">
            <div className="flex justify-between gap-4 py-1">
              <dt className="text-foreground/55">Visitante</dt>
              <dd className="font-medium">{nome || "—"}</dd>
            </div>
            <div className="flex justify-between gap-4 py-1">
              <dt className="text-foreground/55">Empresa</dt>
              <dd className="font-medium">{empresa || "—"}</dd>
            </div>
            <div className="flex justify-between gap-4 py-1">
              <dt className="text-foreground/55">Autorizado por</dt>
              <dd className="font-medium">{setor.nome}</dd>
            </div>
          </dl>
          <div className="flex w-full flex-col gap-2">
            <button type="button" onClick={reiniciar} className={botaoPrimario}>
              Nova visita
            </button>
            <Link
              href="/"
              className="w-full rounded-xl px-5 py-3 text-center text-sm font-medium text-foreground/60"
            >
              Voltar ao início
            </Link>
          </div>
        </div>
      )}
    </main>
  );
}
