"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { buscarSetor } from "@/lib/setores";
import {
  abrirCanal,
  capturarMicrofone,
  criarConexao,
  encerrarConexao,
  type Canal,
  type Sinal,
} from "@/lib/chamada";
import { tocar } from "@/lib/toque";
import {
  assinarVisitas,
  autorizarEntrada,
  funcionarioAtual,
  horaCurta,
  liberarSaida,
  listarVisitas,
  recusarEntrada,
  sair,
  type Funcionario,
  type Visita,
} from "@/lib/portaria";

type EstadoChamada = "conectando" | "falando" | "sem-voz";

const botaoVerde =
  "w-full rounded-xl bg-emerald-600 px-4 py-3.5 text-base font-semibold text-white shadow-sm transition active:scale-[0.99] disabled:opacity-50";
const botaoNeutro =
  "w-full rounded-xl border border-black/15 bg-white px-4 py-3.5 text-base font-semibold text-foreground/70 transition active:scale-[0.99] disabled:opacity-50";
const botaoVermelho =
  "w-full rounded-xl border border-red-300 bg-white px-4 py-3.5 text-base font-semibold text-red-700 transition active:scale-[0.99] disabled:opacity-50";

function nomeSetor(id: string) {
  return buscarSetor(id)?.nome ?? id;
}

export default function Painel() {
  const router = useRouter();
  const [funcionario, setFuncionario] = useState<Funcionario | null>(null);
  const [visitas, setVisitas] = useState<Visita[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const [emChamada, setEmChamada] = useState<Visita | null>(null);
  const [estadoChamada, setEstadoChamada] = useState<EstadoChamada | null>(
    null,
  );

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const conexaoRef = useRef<RTCPeerConnection | null>(null);
  const canalRef = useRef<Canal | null>(null);
  const microfoneRef = useRef<MediaStream | null>(null);
  const candidatosRef = useRef<RTCIceCandidateInit[]>([]);
  const toqueRef = useRef<{ parar: () => void } | null>(null);

  const recarregar = useCallback(async () => {
    setVisitas(await listarVisitas());
  }, []);

  useEffect(() => {
    let ativo = true;
    (async () => {
      const atual = await funcionarioAtual();
      if (!ativo) return;
      if (!atual) {
        router.replace("/entrar");
        return;
      }
      setFuncionario(atual);
      await recarregar();
      if (ativo) setCarregando(false);
    })();
    return () => {
      ativo = false;
    };
  }, [router, recarregar]);

  // Atualiza sozinho quando o banco muda, com recarga a cada 10s como
  // garantia caso a conexão em tempo real caia no 4G da obra.
  useEffect(() => {
    if (!funcionario) return;
    const cancelar = assinarVisitas(() => void recarregar());
    const intervalo = window.setInterval(() => void recarregar(), 10000);
    return () => {
      cancelar();
      window.clearInterval(intervalo);
    };
  }, [funcionario, recarregar]);

  const chamandoVoce = funcionario
    ? visitas.filter(
        (v) => v.status === "chamando" && v.setor_id === funcionario.setor_id,
      )
    : [];
  const outrasChamadas = funcionario
    ? visitas.filter(
        (v) => v.status === "chamando" && v.setor_id !== funcionario.setor_id,
      )
    : [];
  const dentro = visitas.filter((v) => v.status === "dentro");
  const liberadosPorVoce = funcionario
    ? visitas.filter((v) => v.autorizada_por === funcionario.id)
    : [];

  // Toca enquanto houver chamada para este setor e ninguém estiver falando.
  const temChamada = chamandoVoce.length > 0;
  useEffect(() => {
    const deveTocar = temChamada && !emChamada;
    if (deveTocar && !toqueRef.current) toqueRef.current = tocar();
    if (!deveTocar && toqueRef.current) {
      toqueRef.current.parar();
      toqueRef.current = null;
    }
  }, [temChamada, emChamada]);

  const desligar = useCallback((avisarOutroLado: boolean) => {
    if (avisarOutroLado) canalRef.current?.enviar({ tipo: "encerrada" });
    encerrarConexao(conexaoRef.current, microfoneRef.current);
    canalRef.current?.fechar();
    conexaoRef.current = null;
    canalRef.current = null;
    microfoneRef.current = null;
    candidatosRef.current = [];
    if (audioRef.current) audioRef.current.srcObject = null;
    setEmChamada(null);
    setEstadoChamada(null);
  }, []);

  useEffect(() => {
    return () => {
      toqueRef.current?.parar();
      encerrarConexao(conexaoRef.current, microfoneRef.current);
      canalRef.current?.fechar();
    };
  }, []);

  async function atender(visita: Visita) {
    toqueRef.current?.parar();
    toqueRef.current = null;
    setEmChamada(visita);
    setEstadoChamada("conectando");

    const microfone = await capturarMicrofone();
    microfoneRef.current = microfone;
    if (!microfone) setEstadoChamada("sem-voz");

    const canal = abrirCanal(visita.id, (sinal) => void aoReceberSinal(sinal));
    canalRef.current = canal;

    const conexao = criarConexao({
      microfone,
      aoGerarCandidato: (candidato) =>
        canal.enviar({ tipo: "candidato", candidato }),
      aoChegarAudio: (faixa) => {
        if (!audioRef.current) return;
        audioRef.current.srcObject = faixa;
        void audioRef.current.play();
      },
      aoMudarEstado: (estado) => {
        if (estado === "connected") {
          setEstadoChamada(microfoneRef.current ? "falando" : "sem-voz");
        }
        if (estado === "failed") setEstadoChamada("sem-voz");
      },
    });
    conexaoRef.current = conexao;

    canal.enviar({ tipo: "atendida" });

    const oferta = await conexao.createOffer({ offerToReceiveAudio: true });
    await conexao.setLocalDescription(oferta);
    canal.enviar({ tipo: "oferta", sdp: oferta });
  }

  async function aoReceberSinal(sinal: Sinal) {
    const conexao = conexaoRef.current;
    if (!conexao) return;

    if (sinal.tipo === "resposta") {
      await conexao.setRemoteDescription(sinal.sdp);
      for (const candidato of candidatosRef.current) {
        await conexao.addIceCandidate(candidato).catch(() => {});
      }
      candidatosRef.current = [];
      return;
    }

    if (sinal.tipo === "candidato") {
      if (conexao.remoteDescription) {
        await conexao.addIceCandidate(sinal.candidato).catch(() => {});
      } else {
        candidatosRef.current.push(sinal.candidato);
      }
      return;
    }

    if (sinal.tipo === "encerrada") desligar(false);
  }

  async function decidir(
    visita: Visita,
    acao: (id: string, funcionarioId: string) => Promise<string | null>,
  ) {
    if (!funcionario) return;
    setOcupado(visita.id);
    if (emChamada?.id === visita.id) desligar(true);
    await acao(visita.id, funcionario.id);
    await recarregar();
    setOcupado(null);
  }

  if (carregando || !funcionario) {
    return (
      <main className="flex flex-1 items-center justify-center px-5">
        <p className="text-base text-foreground/60">Carregando…</p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-7 px-5 py-8">
      <audio ref={audioRef} autoPlay playsInline className="hidden" />

      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {funcionario.nome}
          </h1>
          <p className="text-sm text-foreground/60">
            {nomeSetor(funcionario.setor_id)}
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            desligar(true);
            await sair();
            router.replace("/entrar");
          }}
          className="rounded-lg px-2 py-1 text-sm font-medium text-foreground/55 underline decoration-dotted"
        >
          Sair
        </button>
      </header>

      {emChamada && (
        <section className="flex flex-col gap-4 rounded-2xl border-2 border-emerald-600 bg-white p-5 shadow-sm">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-emerald-700">
              {estadoChamada === "falando"
                ? "Falando agora"
                : estadoChamada === "sem-voz"
                  ? "Sem voz"
                  : "Conectando a voz…"}
            </p>
            <p className="mt-1 text-xl font-semibold">{emChamada.nome}</p>
            <p className="text-base text-foreground/70">
              {emChamada.empresa ?? "Sem empresa"}
            </p>
            <p className="mt-2 text-base">{emChamada.motivo}</p>
          </div>

          {estadoChamada === "sem-voz" && (
            <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              A voz não conectou — microfone negado ou rede bloqueando. Use o
              botão de ligar abaixo para falar pelo telefone.
            </p>
          )}

          <div className="flex flex-col gap-2">
            <a
              href={`tel:${emChamada.telefone.replace(/[^\d+]/g, "")}`}
              className={`${botaoNeutro} block text-center`}
            >
              Ligar para {emChamada.telefone}
            </a>
            <button
              type="button"
              disabled={ocupado === emChamada.id}
              onClick={() => void decidir(emChamada, autorizarEntrada)}
              className={botaoVerde}
            >
              Autorizar entrada
            </button>
            <button
              type="button"
              disabled={ocupado === emChamada.id}
              onClick={() => void decidir(emChamada, recusarEntrada)}
              className={botaoVermelho}
            >
              Recusar
            </button>
            <button
              type="button"
              onClick={() => desligar(true)}
              className="w-full rounded-xl px-4 py-3 text-sm font-medium text-foreground/55"
            >
              Encerrar a conversa sem decidir
            </button>
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-black/10 bg-white px-5 py-5 shadow-sm">
        <p className="text-sm font-medium text-foreground/60">
          Pessoas dentro da obra agora
        </p>
        <p className="mt-1 text-5xl font-semibold tabular-nums">
          {dentro.length}
        </p>
        <p className="mt-2 text-sm text-foreground/55">
          Só saem da conta quando alguém liberar a saída.
        </p>
      </section>

      {chamandoVoce.length > 0 && !emChamada && (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold uppercase tracking-widest text-brand">
            Chamando você ({chamandoVoce.length})
          </h2>
          {chamandoVoce.map((visita) => (
            <article
              key={visita.id}
              className="flex animate-pulse flex-col gap-4 rounded-2xl border-2 border-brand bg-white p-5 shadow-sm"
            >
              <div>
                <p className="text-lg font-semibold">{visita.nome}</p>
                {visita.empresa && (
                  <p className="text-base text-foreground/70">
                    {visita.empresa}
                  </p>
                )}
                <p className="mt-3 border-t border-black/10 pt-3 text-base">
                  {visita.motivo}
                </p>
                <p className="mt-1 text-sm text-foreground/55">
                  Chegou às {horaCurta(visita.criada_em)}
                </p>
              </div>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => void atender(visita)}
                  className={botaoVerde}
                >
                  Atender
                </button>
                <button
                  type="button"
                  disabled={ocupado === visita.id}
                  onClick={() => void decidir(visita, recusarEntrada)}
                  className={botaoVermelho}
                >
                  Recusar sem falar
                </button>
              </div>
            </article>
          ))}
        </section>
      )}

      {chamandoVoce.length === 0 && !emChamada && (
        <p className="rounded-2xl border border-dashed border-black/15 px-5 py-6 text-center text-base text-foreground/55">
          Nenhuma chamada para você no momento.
        </p>
      )}

      {outrasChamadas.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-widest text-foreground/45">
            Chamando outros setores ({outrasChamadas.length})
          </h2>
          <ul className="flex flex-col gap-2">
            {outrasChamadas.map((visita) => (
              <li
                key={visita.id}
                className="rounded-xl border border-black/10 bg-white px-4 py-3 text-sm"
              >
                <span className="font-medium">{visita.nome}</span>
                <span className="text-foreground/55">
                  {" "}
                  · {nomeSetor(visita.setor_id)} · {horaCurta(visita.criada_em)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-widest text-foreground/45">
          Dentro da obra ({dentro.length})
        </h2>
        {dentro.length === 0 ? (
          <p className="rounded-xl border border-dashed border-black/15 px-4 py-5 text-center text-sm text-foreground/50">
            Ninguém dentro da obra agora.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {dentro.map((visita) => (
              <li
                key={visita.id}
                className="flex flex-col gap-3 rounded-2xl border border-black/10 bg-white p-4 shadow-sm"
              >
                <div>
                  <p className="text-base font-semibold">{visita.nome}</p>
                  <p className="text-sm text-foreground/60">
                    {visita.empresa ?? "Sem empresa"} ·{" "}
                    {nomeSetor(visita.setor_id)}
                  </p>
                  <p className="mt-1 text-sm text-foreground/55">
                    Entrou às {horaCurta(visita.autorizada_em)}
                    {visita.autorizada_por === funcionario.id &&
                      " · liberado por você"}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={ocupado === visita.id}
                  onClick={() => void decidir(visita, liberarSaida)}
                  className={botaoNeutro}
                >
                  Liberar saída
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-widest text-foreground/45">
          Liberados por você ({liberadosPorVoce.length})
        </h2>
        {liberadosPorVoce.length === 0 ? (
          <p className="rounded-xl border border-dashed border-black/15 px-4 py-5 text-center text-sm text-foreground/50">
            Você ainda não liberou ninguém.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {liberadosPorVoce.map((visita) => (
              <li
                key={visita.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-black/10 bg-white px-4 py-3"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">
                    {visita.nome}
                  </span>
                  <span className="block truncate text-xs text-foreground/55">
                    {visita.empresa ?? "Sem empresa"} ·{" "}
                    {horaCurta(visita.autorizada_em)}
                  </span>
                </span>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                    visita.status === "dentro"
                      ? "bg-emerald-100 text-emerald-800"
                      : visita.status === "saiu"
                        ? "bg-black/5 text-foreground/60"
                        : "bg-red-100 text-red-800"
                  }`}
                >
                  {visita.status === "dentro"
                    ? "dentro"
                    : visita.status === "saiu"
                      ? `saiu ${horaCurta(visita.saida_em)}`
                      : "recusado"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
