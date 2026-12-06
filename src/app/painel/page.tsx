"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { buscarSetor } from "@/lib/setores";
import {
  ChamadaEmAndamento,
  ChamadaRecebida,
  PortaoLiberado,
  type EstadoVoz,
} from "@/components/TelaChamada";
import {
  abrirCanal,
  capturarMicrofone,
  criarConexao,
  encerrarConexao,
  ligarAudio,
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

const botaoNeutro =
  "w-full rounded-xl border border-black/15 bg-white px-4 py-3.5 text-base font-semibold text-foreground/70 transition active:scale-[0.99] disabled:opacity-50";

function nomeSetor(id: string) {
  return buscarSetor(id)?.nome ?? id;
}

function segundosDesde(iso: string | null, agora: number): number {
  if (!iso) return 0;
  return Math.max(0, Math.floor((agora - new Date(iso).getTime()) / 1000));
}

export default function Painel() {
  const router = useRouter();
  const [funcionario, setFuncionario] = useState<Funcionario | null>(null);
  const [visitas, setVisitas] = useState<Visita[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState<string | null>(null);
  // Começa em zero e só recebe a hora depois de montar: durante a geração
  // estática da página não existe "agora".
  const [agora, setAgora] = useState(0);

  const [emChamada, setEmChamada] = useState<Visita | null>(null);
  const [estadoVoz, setEstadoVoz] = useState<EstadoVoz>("conectando");
  const [inicioConversa, setInicioConversa] = useState<number | null>(null);
  const [mudo, setMudo] = useState(false);
  const [precisaToque, setPrecisaToque] = useState(false);
  const [liberada, setLiberada] = useState<Visita | null>(null);
  // Visitas em que o próprio visitante desligou: param de tocar na hora,
  // sem esperar o banco confirmar o cancelamento.
  const [desistiram, setDesistiram] = useState<string[]>([]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const conexaoRef = useRef<RTCPeerConnection | null>(null);
  const canalRef = useRef<Canal | null>(null);
  const microfoneRef = useRef<MediaStream | null>(null);
  const candidatosRef = useRef<RTCIceCandidateInit[]>([]);
  const toqueRef = useRef<{ parar: () => void } | null>(null);

  const recarregar = useCallback(async () => {
    setVisitas(await listarVisitas());
  }, []);

  // Relógio de um segundo, para os contadores das telas de chamada.
  useEffect(() => {
    const intervalo = window.setInterval(() => setAgora(Date.now()), 500);
    return () => window.clearInterval(intervalo);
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
        (v) =>
          v.status === "chamando" &&
          v.setor_id === funcionario.setor_id &&
          !desistiram.includes(v.id),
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

  // A chamada mais antiga toma a tela inteira, como um telefone tocando.
  const recebendo =
    !emChamada && !liberada ? (chamandoVoce[0] ?? null) : null;

  useEffect(() => {
    const deveTocar = recebendo !== null;
    if (deveTocar && !toqueRef.current) toqueRef.current = tocar();
    if (!deveTocar && toqueRef.current) {
      toqueRef.current.parar();
      toqueRef.current = null;
    }
  }, [recebendo]);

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
    setInicioConversa(null);
    setMudo(false);
    setPrecisaToque(false);
    setEstadoVoz("conectando");
  }, []);

  useEffect(() => {
    return () => {
      toqueRef.current?.parar();
      encerrarConexao(conexaoRef.current, microfoneRef.current);
      canalRef.current?.fechar();
    };
  }, []);

  async function aoReceberSinal(sinal: Sinal, visita: Visita) {
    // O visitante desligou: a tela de conversa sai na hora e a chamada
    // não volta a tocar, porque ele também cancelou a visita no banco.
    if (sinal.tipo === "encerrada") {
      setDesistiram((atuais) => [...atuais, visita.id]);
      desligar(false);
      void recarregar();
      return;
    }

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
    }
  }

  async function aceitar(visita: Visita) {
    toqueRef.current?.parar();
    toqueRef.current = null;
    setEmChamada(visita);
    setInicioConversa(Date.now());
    setEstadoVoz("conectando");
    setPrecisaToque(false);

    const microfone = await capturarMicrofone();
    microfoneRef.current = microfone;
    if (!microfone) setEstadoVoz("sem-voz");

    const canal = abrirCanal(visita.id, (sinal) => {
      void aoReceberSinal(sinal, visita);
    });
    canalRef.current = canal;

    const conexao = criarConexao({
      microfone,
      aoGerarCandidato: (candidato) =>
        canal.enviar({ tipo: "candidato", candidato }),
      aoChegarAudio: (faixa) => {
        void ligarAudio(audioRef.current, faixa).then((tocou) =>
          setPrecisaToque(!tocou),
        );
      },
      aoMudarEstado: (estado) => {
        if (estado === "connected") {
          setEstadoVoz(microfoneRef.current ? "falando" : "sem-voz");
        }
        if (estado === "failed" || estado === "disconnected") {
          setEstadoVoz("sem-voz");
        }
      },
    });
    conexaoRef.current = conexao;

    canal.enviar({ tipo: "atendida" });

    const oferta = await conexao.createOffer({ offerToReceiveAudio: true });
    await conexao.setLocalDescription(oferta);
    canal.enviar({ tipo: "oferta", sdp: oferta });
  }

  /** Toque da pessoa que libera o áudio quando o navegador recusou tocar. */
  async function liberarSom() {
    const elemento = audioRef.current;
    if (!elemento) return;
    elemento.muted = false;
    elemento.volume = 1;
    try {
      await elemento.play();
      setPrecisaToque(false);
    } catch {
      setPrecisaToque(true);
    }
  }

  function alternarMudo() {
    const faixas = microfoneRef.current?.getAudioTracks() ?? [];
    const novoMudo = !mudo;
    faixas.forEach((faixa) => (faixa.enabled = !novoMudo));
    setMudo(novoMudo);
  }

  async function decidir(
    visita: Visita,
    acao: (id: string, funcionarioId: string) => Promise<string | null>,
    mostrarConfirmacao = false,
  ) {
    if (!funcionario) return;
    setOcupado(visita.id);
    if (emChamada?.id === visita.id) desligar(true);
    await acao(visita.id, funcionario.id);
    await recarregar();
    setOcupado(null);
    if (mostrarConfirmacao) setLiberada(visita);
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

      {recebendo && (
        <ChamadaRecebida
          visita={recebendo}
          segundos={segundosDesde(recebendo.criada_em, agora)}
          aoAceitar={() => void aceitar(recebendo)}
          aoRecusar={() => void decidir(recebendo, recusarEntrada)}
        />
      )}

      {emChamada && (
        <ChamadaEmAndamento
          visita={emChamada}
          estadoVoz={estadoVoz}
          segundos={
            inicioConversa ? Math.floor((agora - inicioConversa) / 1000) : 0
          }
          mudo={mudo}
          ocupado={ocupado === emChamada.id}
          precisaToque={precisaToque}
          aoLiberarSom={() => void liberarSom()}
          aoAlternarMudo={alternarMudo}
          aoLiberar={() => void decidir(emChamada, autorizarEntrada, true)}
          aoRecusar={() => void decidir(emChamada, recusarEntrada)}
          aoEncerrar={() => desligar(true)}
        />
      )}

      {liberada && (
        <PortaoLiberado visita={liberada} aoFechar={() => setLiberada(null)} />
      )}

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

      {chamandoVoce.length > 1 && (
        <p className="rounded-xl border border-brand bg-brand/5 px-4 py-3 text-sm font-medium text-brand">
          Mais {chamandoVoce.length - 1} pessoa
          {chamandoVoce.length > 2 ? "s" : ""} esperando na portaria.
        </p>
      )}

      {chamandoVoce.length === 0 && (
        <p className="rounded-2xl border border-dashed border-black/15 px-5 py-6 text-center text-base text-foreground/55">
          Nenhuma chamada para você no momento. Deixe esta tela aberta para
          receber.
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
