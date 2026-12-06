"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Cabecalho } from "@/components/Cabecalho";
import { SETORES, type Setor } from "@/lib/setores";
import { criarVisita, statusDaVisita } from "@/lib/portaria";

type Etapa =
  | "setor"
  | "dados"
  | "chamando"
  | "autorizado"
  | "recusado"
  | "sem-resposta";

/** Tempo até avisar o visitante de que ninguém atendeu. */
const SEGUNDOS_ATE_DESISTIR = 60;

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
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [segundos, setSegundos] = useState(0);
  const visitaId = useRef<string | null>(null);

  // Enquanto chama, pergunta ao banco se o funcionário já decidiu.
  useEffect(() => {
    if (etapa !== "chamando" || !visitaId.current) return;

    const inicio = Date.now();
    const intervalo = window.setInterval(async () => {
      const passados = Math.floor((Date.now() - inicio) / 1000);
      setSegundos(passados);

      const status = await statusDaVisita(visitaId.current!);
      if (status === "dentro") setEtapa("autorizado");
      else if (status === "recusada") setEtapa("recusado");
      else if (passados >= SEGUNDOS_ATE_DESISTIR) setEtapa("sem-resposta");
    }, 2500);

    return () => window.clearInterval(intervalo);
  }, [etapa]);

  function recomeçar() {
    visitaId.current = null;
    setEtapa("setor");
    setSetor(null);
    setNome("");
    setEmpresa("");
    setTelefone("");
    setMotivo("");
    setSegundos(0);
    setErro("");
  }

  async function chamar(evento: React.FormEvent) {
    evento.preventDefault();
    if (!setor) return;
    setEnviando(true);
    setErro("");

    const id = await criarVisita({
      nome,
      empresa,
      telefone,
      motivo,
      setor_id: setor.id,
    });

    if (!id) {
      setErro("Não foi possível chamar agora. Tente novamente.");
      setEnviando(false);
      return;
    }

    visitaId.current = id;
    setSegundos(0);
    setEnviando(false);
    setEtapa("chamando");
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
            subtitulo="Esses dados aparecem para quem você está chamando."
            onVoltar={() => setEtapa("setor")}
          />
          <form className="flex flex-col gap-4" onSubmit={chamar}>
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Seu nome</span>
              <input
                className={campo}
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                autoComplete="name"
                required
                minLength={2}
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
                minLength={8}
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
                minLength={3}
              />
            </label>

            {erro && (
              <p role="alert" className="text-sm font-medium text-red-700">
                {erro}
              </p>
            )}

            <button type="submit" className={botaoPrimario} disabled={enviando}>
              {enviando ? "Chamando…" : `Chamar ${setor.nome}`}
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
              Aguarde no portão. A resposta aparece nesta tela.
            </p>
            <p className="mt-3 text-sm tabular-nums text-foreground/45">
              {segundos}s
            </p>
          </div>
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
              Dirija-se ao {setor.nome.toLowerCase()} e use o colete e o
              capacete exigidos na obra.
            </p>
          </div>
          <p className="rounded-xl border border-black/10 bg-white px-4 py-3 text-sm text-foreground/65">
            Para sair, procure quem te liberou: a saída também precisa ser
            autorizada.
          </p>
          <button type="button" onClick={recomeçar} className={botaoPrimario}>
            Nova visita
          </button>
        </div>
      )}

      {etapa === "recusado" && (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-red-600 text-4xl font-bold text-white">
            ✕
          </span>
          <div aria-live="polite">
            <h1 className="text-2xl font-semibold tracking-tight">
              Entrada não autorizada
            </h1>
            <p className="mt-2 text-base text-foreground/70">
              Quem você chamou não liberou a entrada agora.
            </p>
          </div>
          <button type="button" onClick={recomeçar} className={botaoPrimario}>
            Chamar outro setor
          </button>
        </div>
      )}

      {etapa === "sem-resposta" && setor && (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
          <span className="flex h-20 w-20 items-center justify-center rounded-full bg-amber-500 text-4xl font-bold text-white">
            !
          </span>
          <div aria-live="polite">
            <h1 className="text-2xl font-semibold tracking-tight">
              Ninguém atendeu
            </h1>
            <p className="mt-2 text-base text-foreground/70">
              {setor.nome} não respondeu em um minuto. A chamada continua
              registrada.
            </p>
          </div>
          <div className="flex w-full flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                setSegundos(0);
                setEtapa("chamando");
              }}
              className={botaoPrimario}
            >
              Continuar esperando
            </button>
            <button
              type="button"
              onClick={recomeçar}
              className="w-full rounded-xl border border-black/15 bg-white px-5 py-4 text-base font-semibold text-foreground/70"
            >
              Chamar outro setor
            </button>
          </div>
          <p className="text-sm text-foreground/55">
            Em último caso, use o telefone fixado no portão.
          </p>
        </div>
      )}

      {etapa !== "setor" && etapa !== "dados" && (
        <Link
          href="/"
          className="mt-auto text-center text-sm font-medium text-foreground/50 underline decoration-dotted"
        >
          Voltar ao início
        </Link>
      )}
    </main>
  );
}
