"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Cabecalho } from "@/components/Cabecalho";
import { SETORES, type Setor } from "@/lib/setores";
import { cancelarVisita, criarVisita, statusDaVisita } from "@/lib/portaria";
import {
  ChamadaSaindo,
  ConversaVisitante,
  type EstadoVoz,
} from "@/components/TelaChamada";
import { tocarChamando, type Toque } from "@/lib/toque";
import {
  abrirCanal,
  capturarMicrofone,
  criarConexao,
  encerrarConexao,
  ligarAudio,
  type Canal,
  type Sinal,
} from "@/lib/chamada";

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
  const [atendido, setAtendido] = useState(false);
  const [microfoneLiberado, setMicrofoneLiberado] = useState(true);
  const [mudo, setMudo] = useState(false);
  const [estadoVoz, setEstadoVoz] = useState<EstadoVoz>("conectando");
  const [precisaToque, setPrecisaToque] = useState(false);
  const [agora, setAgora] = useState(0);
  const [inicioChamada, setInicioChamada] = useState<number | null>(null);
  const [inicioConversa, setInicioConversa] = useState<number | null>(null);

  const visitaId = useRef<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const conexaoRef = useRef<RTCPeerConnection | null>(null);
  const canalRef = useRef<Canal | null>(null);
  const microfoneRef = useRef<MediaStream | null>(null);
  const candidatosRef = useRef<RTCIceCandidateInit[]>([]);
  const toqueRef = useRef<Toque | null>(null);

  // Relógio de meio segundo, para os contadores das telas de chamada.
  useEffect(() => {
    const intervalo = window.setInterval(() => setAgora(Date.now()), 500);
    return () => window.clearInterval(intervalo);
  }, []);

  // "Tuut… tuut" enquanto ninguém atende.
  const chamandoAgora = etapa === "chamando" && !atendido;
  useEffect(() => {
    if (chamandoAgora && !toqueRef.current) toqueRef.current = tocarChamando();
    if (!chamandoAgora && toqueRef.current) {
      toqueRef.current.parar();
      toqueRef.current = null;
    }
  }, [chamandoAgora]);

  useEffect(() => () => toqueRef.current?.parar(), []);

  /**
   * Desliga a voz. `avisarOutroLado` manda o sinal de "desliguei", para a
   * tela de quem atendeu sair da conversa junto — é o que faz a chamada
   * terminar nos dois aparelhos, e não só neste.
   */
  const encerrarVoz = useCallback((avisarOutroLado = false) => {
    if (avisarOutroLado) canalRef.current?.enviar({ tipo: "encerrada" });
    encerrarConexao(conexaoRef.current, microfoneRef.current);
    canalRef.current?.fechar();
    conexaoRef.current = null;
    canalRef.current = null;
    microfoneRef.current = null;
    candidatosRef.current = [];
    if (audioRef.current) audioRef.current.srcObject = null;
    setAtendido(false);
    setInicioConversa(null);
    setMudo(false);
    setPrecisaToque(false);
    setEstadoVoz("conectando");
  }, []);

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
    const novoMudo = !mudo;
    microfoneRef.current
      ?.getAudioTracks()
      .forEach((faixa) => (faixa.enabled = !novoMudo));
    setMudo(novoMudo);
  }

  async function cancelar() {
    const id = visitaId.current;
    encerrarVoz(true);
    if (id) await cancelarVisita(id);
    recomeçar();
  }

  useEffect(() => () => encerrarVoz(), [encerrarVoz]);

  // Enquanto chama, pergunta ao banco se o funcionário já decidiu.
  useEffect(() => {
    if (etapa !== "chamando" || !visitaId.current) return;

    const inicio = Date.now();
    const intervalo = window.setInterval(async () => {
      const passados = Math.floor((Date.now() - inicio) / 1000);
      const status = await statusDaVisita(visitaId.current!);
      if (status === "dentro") {
        encerrarVoz();
        setEtapa("autorizado");
      } else if (status === "recusada") {
        encerrarVoz();
        setEtapa("recusado");
      } else if (passados >= SEGUNDOS_ATE_DESISTIR && !atendido) {
        setEtapa("sem-resposta");
      }
    }, 2500);

    return () => window.clearInterval(intervalo);
  }, [etapa, atendido, encerrarVoz]);

  async function aoReceberSinal(sinal: Sinal) {
    if (sinal.tipo === "atendida") {
      setAtendido(true);
      setInicioConversa((atual) => atual ?? Date.now());
      return;
    }

    if (sinal.tipo === "oferta") {
      setAtendido(true);
      setInicioConversa((atual) => atual ?? Date.now());
      const conexao = criarConexao({
        microfone: microfoneRef.current,
        aoGerarCandidato: (candidato) =>
          canalRef.current?.enviar({ tipo: "candidato", candidato }),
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

      await conexao.setRemoteDescription(sinal.sdp);
      for (const candidato of candidatosRef.current) {
        await conexao.addIceCandidate(candidato).catch(() => {});
      }
      candidatosRef.current = [];

      const resposta = await conexao.createAnswer();
      await conexao.setLocalDescription(resposta);
      canalRef.current?.enviar({ tipo: "resposta", sdp: resposta });
      return;
    }

    if (sinal.tipo === "candidato") {
      const conexao = conexaoRef.current;
      if (conexao?.remoteDescription) {
        await conexao.addIceCandidate(sinal.candidato).catch(() => {});
      } else {
        candidatosRef.current.push(sinal.candidato);
      }
      return;
    }

    if (sinal.tipo === "encerrada") {
      encerrarConexao(conexaoRef.current, null);
      conexaoRef.current = null;
      setAtendido(false);
    }
  }

  function recomeçar() {
    encerrarVoz();
    visitaId.current = null;
    setEtapa("setor");
    setSetor(null);
    setNome("");
    setEmpresa("");
    setTelefone("");
    setMotivo("");
    setErro("");
    setInicioChamada(null);
    setInicioConversa(null);
  }

  async function chamar(evento: React.FormEvent) {
    evento.preventDefault();
    if (!setor) return;
    setEnviando(true);
    setErro("");

    // Pede o microfone agora, no toque do botão, para a voz já estar
    // pronta quando alguém atender. Negar não impede a chamada.
    microfoneRef.current = await capturarMicrofone();
    setMicrofoneLiberado(microfoneRef.current !== null);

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
    canalRef.current = abrirCanal(id, (sinal) => void aoReceberSinal(sinal));
    setAtendido(false);
    setEstadoVoz("conectando");
    setPrecisaToque(false);
    setInicioChamada(Date.now());
    setInicioConversa(null);
    setEnviando(false);
    setEtapa("chamando");
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-7 px-5 py-8">
      <audio ref={audioRef} autoPlay playsInline className="hidden" />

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

            <p className="text-center text-xs text-foreground/50">
              O celular vai pedir o microfone: é para você conversar por voz
              com quem atender.
            </p>
          </form>
        </>
      )}

      {etapa === "chamando" &&
        setor &&
        (atendido ? (
          <ConversaVisitante
            setor={setor.nome}
            segundos={
              inicioConversa ? Math.floor((agora - inicioConversa) / 1000) : 0
            }
            mudo={mudo}
            semMicrofone={!microfoneLiberado}
            estadoVoz={estadoVoz}
            precisaToque={precisaToque}
            aoLiberarSom={() => void liberarSom()}
            aoAlternarMudo={alternarMudo}
            aoEncerrar={() => void cancelar()}
          />
        ) : (
          <ChamadaSaindo
            setor={setor.nome}
            segundos={
              inicioChamada ? Math.floor((agora - inicioChamada) / 1000) : 0
            }
            aoCancelar={() => void cancelar()}
          />
        ))}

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
                setInicioChamada(Date.now());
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
