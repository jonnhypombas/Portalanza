"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { CheckCheck, ChevronRight, CircleAlert, CircleX, QrCode } from "lucide-react";
import { Cabecalho } from "@/components/Cabecalho";
import { IconeSetor } from "@/components/IconeSetor";
import { Aviso, AreaTexto, Botao, Campo, Desfecho } from "@/components/ui";
import { SETORES, type Setor } from "@/lib/setores";
import { cpfValido, formatarCpf } from "@/lib/cpf";
import { telefoneValido } from "@/lib/telefone";
import {
  assinarObra,
  codigoDaObraAgora,
  codigoNoServidor,
} from "@/lib/obra";
import { GuardarObra } from "@/components/GuardarObra";
import {
  Turnstile,
  turnstileLigado,
  type EstadoTurnstile,
} from "@/components/Turnstile";
import { CapturaDeSelfie, type Selfie } from "@/components/CapturaDeSelfie";
import {
  cancelarVisita,
  criarVisita,
  obraAberta,
  recadoDaRecusa,
  statusDaVisita,
} from "@/lib/portaria";
import {
  ChamadaSaindo,
  ConversaVisitante,
  type EstadoVoz,
} from "@/components/TelaChamada";
import { tocarChamando, type Toque } from "@/lib/toque";
import { desbloquearSom } from "@/lib/som";
import {
  abrirCanal,
  autorizacaoDoMicrofone,
  criarConexao,
  encaixarCamera,
  encerrarConexao,
  liberarCamera,
  ligarAudio,
  pedirCamera,
  pedirMicrofone,
  servidoresDeVoz,
  type Canal,
  type EntradaDaCamera,
  type MotivoMicrofone,
  type Sinal,
} from "@/lib/chamada";
import {
  ComoAutorizar,
  recadoDoMicrofone,
} from "@/components/AutorizarMicrofone";

type Etapa =
  | "setor"
  | "dados"
  | "chamando"
  | "autorizado"
  | "recusado"
  | "sem-resposta";

/** Tempo até avisar o visitante de que ninguém atendeu. */
const SEGUNDOS_ATE_DESISTIR = 60;

export default function Visitante() {
  const [etapa, setEtapa] = useState<Etapa>("setor");
  const [setor, setSetor] = useState<Setor | null>(null);
  /**
   * O código da obra, do QR colado no portão.
   *
   * `undefined` = ainda não olhou (o desenho do servidor, onde não existe
   * navegador). `null` = olhou e não achou — e aí não há o que chamar. A
   * diferença importa: sem ela, a tela pisca "leia o QR" por um instante
   * para quem tem o código guardado.
   *
   * Lido com `useSyncExternalStore`, que é o jeito do React de ler algo que
   * só existe no navegador sem brigar com o desenho do servidor. A primeira
   * tentativa foi um `useEffect` com `setState`, e o ESLint reclamou com
   * razão: aquilo desenha a tela duas vezes toda visita.
   */
  const codigoDaObra = useSyncExternalStore(
    assinarObra,
    codigoDaObraAgora,
    codigoNoServidor,
  );

  /**
   * Sem código no navegador, esta obra aceita chamada assim mesmo?
   *
   * `null` = ainda perguntando ao banco. `true` = pode chamar sem QR.
   * `false` = exige o QR, e a tela diz isso.
   *
   * Quem decide é `obras.exige_codigo`, no banco (migração 0019). O site
   * não tem nem como saber o código: ele continua só lá. Isso é o que
   * permite ligar e desligar com um UPDATE, sem publicar nada.
   */
  const [obraSemQr, setObraSemQr] = useState<boolean | null>(null);
  const [fichaTurnstile, setFichaTurnstile] = useState("");
  const [estadoTurnstile, setEstadoTurnstile] = useState<EstadoTurnstile>(
    turnstileLigado ? "esperando" : "desligado",
  );
  const [nome, setNome] = useState("");
  const [empresa, setEmpresa] = useState("");
  const [telefone, setTelefone] = useState("");
  const [motivo, setMotivo] = useState("");
  const [cpf, setCpf] = useState("");
  const [selfie, setSelfie] = useState<Selfie | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [atendido, setAtendido] = useState(false);
  /**
   * A câmera do visitante, quando ela ligou.
   *
   * É estado e não `ref` porque a tela DESENHA com isto: a pessoa vê a
   * própria imagem enquanto fala. Ninguém deve ser filmado sem perceber, e
   * quem está no portão tem o direito de ver que o rosto dele está indo ao
   * vivo para dentro da obra. Se a câmera não vier, fica `null` e a chamada
   * segue só com voz, sem a tela prometer o que não está acontecendo.
   */
  const [camera, setCamera] = useState<MediaStream | null>(null);
  /** Onde a câmera parou, para a tela poder dizer. Null = ainda não tentou. */
  const [entradaDaCamera, setEntradaDaCamera] =
    useState<EntradaDaCamera | null>(null);
  const [microfoneLiberado, setMicrofoneLiberado] = useState(true);
  const [motivoMic, setMotivoMic] = useState<MotivoMicrofone>("ok");
  const [micBloqueado, setMicBloqueado] = useState(false);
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

  // Se o navegador já tem este site bloqueado, melhor dizer antes de chamar
  // do que depois, quando alguém já estiver do outro lado esperando a voz.
  useEffect(() => {
    void autorizacaoDoMicrofone().then((estado) =>
      setMicBloqueado(estado === "bloqueado"),
    );
  }, []);

  /*
   * Sem código guardado, pergunta ao banco se esta obra aceita assim.
   *
   * Só pergunta quando não há código: quem chegou pelo QR não paga a ida e
   * volta. `codigoDaObra === undefined` é o desenho do servidor, onde não
   * existe navegador nem pergunta a fazer.
   */
  useEffect(() => {
    if (codigoDaObra !== null) return;
    let valendo = true;
    void obraAberta().then((nome) => {
      if (valendo) setObraSemQr(nome !== null);
    });
    return () => {
      valendo = false;
    };
  }, [codigoDaObra]);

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
    // Quem para as faixas da câmera é `encerrarConexao`, logo acima, que
    // chama `liberarCamera`. Aqui só se esquece a referência, para a tela
    // parar de desenhar um vídeo que já morreu.
    setCamera(null);
    setEntradaDaCamera(null);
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
      const { servidores } = await servidoresDeVoz(visitaId.current);

      const conexao = criarConexao({
        servidores,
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

      // A câmera é pedida só agora, quando alguém atendeu de verdade: não
      // faz sentido acender a câmera de quem está esperando na fila. Se não
      // vier, a chamada segue só com voz — é por isso que ela é pedida à
      // parte do microfone, e não na mesma chamada do navegador.
      //
      // E entra aqui, depois da oferta, para ser encaixada no canal de vídeo
      // que quem atende abriu, em vez de abrir um canal novo e esperar que
      // os dois se encontrem. Ver `encaixarCamera`.
      const cameraDaChamada = await pedirCamera();
      const entrada = await encaixarCamera(conexao, cameraDaChamada);
      setEntradaDaCamera(entrada);
      // A tela só avisa "sua câmera está ligada" se a imagem está indo
      // mesmo. Câmera acesa que não chega a ninguém é pior que nenhuma.
      setCamera(entrada === "ok" ? cameraDaChamada : null);
      if (entrada !== "ok") liberarCamera();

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
    setCpf("");
    if (selfie) URL.revokeObjectURL(selfie.url);
    setSelfie(null);
    setErro("");
    setInicioChamada(null);
    setInicioConversa(null);
  }

  async function chamar(evento: React.FormEvent) {
    evento.preventDefault();
    // Sem `codigoDaObra` a chamada continua valendo: quem resolve a obra é
    // o banco, pela coluna `exige_codigo` — ver a migração 0019.
    if (!setor) return;

    // Conferido aqui só para avisar antes; quem recusa de verdade é o banco.
    if (!cpfValido(cpf)) {
      setErro("Esse CPF não existe. Confira os números e tente de novo.");
      return;
    }
    if (!telefoneValido(telefone)) {
      setErro(
        "Escreva o telefone com DDD: 10 dígitos para fixo, 11 para celular.",
      );
      return;
    }
    if (!selfie) {
      setErro("Tire a foto antes de chamar: é ela que aparece para quem atender.");
      return;
    }

    setEnviando(true);
    setErro("");

    // Ainda dentro do toque da pessoa no botão: é o momento em que o
    // celular aceita liberar o som para o resto da chamada.
    desbloquearSom();

    // Pede o microfone agora, no toque do botão, para a voz já estar
    // pronta quando alguém atender. Negar não impede a chamada.
    // Atenção ao nome: `motivo`, nesta função, é o motivo da visita que a
    // pessoa digitou. Desestruturar `{ motivo }` do microfone aqui esconde o
    // do formulário e manda o motivo errado para o banco — já aconteceu.
    const pedido = await pedirMicrofone();
    microfoneRef.current = pedido.microfone;
    setMicrofoneLiberado(pedido.microfone !== null);
    setMotivoMic(pedido.motivo);

    const chamada = await criarVisita({
      // Vazio quando não houve QR. O banco cai na obra aberta, se houver
      // uma; não havendo, responde `obra_desconhecida` e a tela pede o QR.
      obra: codigoDaObra ?? "",
      nome,
      empresa,
      telefone,
      motivo,
      setor_id: setor.id,
      cpf,
      selfie: selfie.blob,
      turnstile: fichaTurnstile,
    });

    if (!chamada.ok) {
      setErro(recadoDaRecusa(chamada.motivo));
      setEnviando(false);
      return;
    }

    const id = chamada.id;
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

  // Ainda não olhou se existe código guardado. Um instante, e sem piscar
  // "leia o QR" na cara de quem tem o código.
  if (codigoDaObra === undefined) {
    return <main className="mx-auto w-full max-w-md flex-1 px-5 py-8" />;
  }

  // Sem código, e ainda esperando a resposta do banco sobre esta obra.
  // Mesmo motivo do caso de cima: não piscar "leia o QR" sem precisar.
  if (codigoDaObra === null && obraSemQr === null) {
    return <main className="mx-auto w-full max-w-md flex-1 px-5 py-8" />;
  }

  /*
   * Sem código da obra, e esta obra exige código: não há chamada.
   *
   * É esta a barreira do "site aberto para o mundo": com ela, só quem leu o
   * QR colado no portão faz a portaria tocar. O código fica guardado no
   * navegador — ver src/lib/obra.ts.
   *
   * ELA PODE SER DESLIGADA POR OBRA, no banco, e hoje está desligada para
   * teste (`obras.exige_codigo = false`, migração 0019). Desligada, esta
   * tela mostra os setores para qualquer um que abra o endereço — o que é
   * conveniente para testar e é, honestamente, o site aberto para o mundo
   * de novo. Quem segura nesse estado são os limites por hora e o CPF.
   */
  if (codigoDaObra === null && obraSemQr === false) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 py-8">
        <Desfecho
          tom="alerta"
          icone={<QrCode size={38} strokeWidth={2.2} aria-hidden />}
          titulo="Leia o QR do portão"
          acoes={
            <>
              <Aviso tom="info">
                Em último caso, use o telefone fixado no portão.
              </Aviso>
              <Link
                href="/"
                className="text-center text-sm font-medium text-suave underline decoration-dotted underline-offset-4"
              >
                Voltar ao início
              </Link>
            </>
          }
        >
          <p className="text-[0.975rem] leading-relaxed text-suave text-balance">
            Para chamar alguém da obra, aponte a câmera do celular para o QR
            colado no portão. Ele abre esta mesma tela já ligada à obra certa.
          </p>
        </Desfecho>
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-7 px-5 py-8">
      {/* Guarda o código que veio no endereço, para o visitante não precisar
          ler o QR de novo depois de recarregar a página. Não desenha nada. */}
      <GuardarObra />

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
                  className="group flex w-full items-center gap-4 rounded-3xl bg-superficie p-4 text-left shadow-cartao ring-1 ring-inset ring-black/[0.06] transition duration-150 active:scale-[0.985]"
                >
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-claro text-brand">
                    <IconeSetor icone={item.icone} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold tracking-tight">
                      {item.nome}
                    </span>
                    <span className="mt-0.5 block text-sm leading-snug text-suave">
                      {item.descricao}
                    </span>
                  </span>
                  <ChevronRight
                    size={20}
                    aria-hidden
                    className="shrink-0 text-foreground/25 transition group-hover:translate-x-0.5"
                  />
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
            <Campo
              rotulo="Seu nome"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              autoComplete="name"
              required
              minLength={2}
            />

            <Campo
              rotulo={
                <>
                  Empresa{" "}
                  <span className="font-normal text-suave">(se houver)</span>
                </>
              }
              value={empresa}
              onChange={(e) => setEmpresa(e.target.value)}
              autoComplete="organization"
            />

            <Campo
              rotulo="Telefone"
              value={telefone}
              onChange={(e) => setTelefone(e.target.value)}
              inputMode="tel"
              autoComplete="tel"
              placeholder="(00) 00000-0000"
              required
              minLength={8}
              aria-invalid={telefone.length > 0 && !telefoneValido(telefone)}
              dica={
                telefone.length >= 10 && !telefoneValido(telefone)
                  ? "Com DDD: 10 dígitos para fixo, 11 para celular."
                  : "Com DDD. É por ele que a portaria liga de volta."
              }
            />

            <Campo
              rotulo="CPF"
              value={cpf}
              onChange={(e) => setCpf(formatarCpf(e.target.value))}
              inputMode="numeric"
              placeholder="000.000.000-00"
              required
              aria-invalid={cpf.length === 14 && !cpfValido(cpf)}
              dica={
                cpf.length === 14 && !cpfValido(cpf)
                  ? "Esse CPF não existe. Confira os números."
                  : "Fica só no registro da obra. Quem você está chamando não vê."
              }
            />

            <AreaTexto
              rotulo="Motivo da visita"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Ex.: entrega de 20 sacos de cimento, nota 4512"
              required
              minLength={3}
            />

            {erro && (
              <Aviso tom="erro" role="alert">
                {erro}
              </Aviso>
            )}

            <CapturaDeSelfie selfie={selfie} aoTirar={setSelfie} />

            {/* O aviso do microfone vem antes do botão de propósito: depois
                dele, a pessoa já tocou e o recado chega tarde. */}
            {micBloqueado || (!microfoneLiberado && motivoMic !== "ok") ? (
              <div className="flex flex-col gap-3">
                <Aviso tom="alerta">
                  {micBloqueado
                    ? "O microfone está bloqueado para este site, então quem atender não vai te ouvir. Dá para chamar assim mesmo, mas é melhor liberar antes:"
                    : recadoDoMicrofone(motivoMic)}
                </Aviso>
                <ComoAutorizar />
              </div>
            ) : (
              <p className="px-2 text-xs leading-relaxed text-suave">
                O celular vai pedir o microfone: é para você conversar por voz
                com quem atender. Depois de autorizar uma vez, ele não pergunta
                mais.
              </p>
            )}

            {/*
              O desafio da Cloudflare. Não desenha nada quando não há chave
              configurada, e some sozinho se o script não carregar — ver o
              comentário no alto de src/app/api/chamar/route.ts: a campainha
              não pode depender de um script de terceiro ter baixado.
            */}
            <Turnstile
              aoMudar={(ficha, estado) => {
                setFichaTurnstile(ficha);
                setEstadoTurnstile(estado);
              }}
            />

            <Botao
              type="submit"
              disabled={enviando || estadoTurnstile === "esperando"}
              className="mt-1"
            >
              {enviando
                ? "Chamando…"
                : estadoTurnstile === "esperando"
                  ? "Conferindo…"
                  : `Chamar ${setor.nome}`}
            </Botao>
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
            camera={camera}
          entradaDaCamera={entradaDaCamera}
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
        <Desfecho
          tom="ok"
          icone={<CheckCheck size={38} strokeWidth={2.4} aria-hidden />}
          titulo="Entrada autorizada"
          acoes={
            <>
              <Aviso tom="info">
                Para sair, procure quem te liberou: a saída também precisa ser
                autorizada.
              </Aviso>
              <Botao onClick={recomeçar}>Nova visita</Botao>
            </>
          }
        >
          <p className="text-[0.975rem] leading-relaxed text-suave text-balance">
            Dirija-se ao {setor.nome.toLowerCase()} e use o colete e o capacete
            exigidos na obra.
          </p>
        </Desfecho>
      )}

      {etapa === "recusado" && (
        <Desfecho
          tom="erro"
          icone={<CircleX size={38} strokeWidth={2.4} aria-hidden />}
          titulo="Entrada não autorizada"
          acoes={<Botao onClick={recomeçar}>Chamar outro setor</Botao>}
        >
          <p className="text-[0.975rem] leading-relaxed text-suave text-balance">
            Quem você chamou não liberou a entrada agora.
          </p>
        </Desfecho>
      )}

      {etapa === "sem-resposta" && setor && (
        <Desfecho
          tom="alerta"
          icone={<CircleAlert size={38} strokeWidth={2.4} aria-hidden />}
          titulo="Ninguém atendeu"
          acoes={
            <>
              <Botao
                onClick={() => {
                  setInicioChamada(Date.now());
                  setEtapa("chamando");
                }}
              >
                Continuar esperando
              </Botao>
              <Botao variante="claro" onClick={recomeçar}>
                Chamar outro setor
              </Botao>
              <p className="pt-1 text-xs leading-relaxed text-suave">
                Em último caso, use o telefone fixado no portão.
              </p>
            </>
          }
        >
          <p className="text-[0.975rem] leading-relaxed text-suave text-balance">
            {setor.nome} não respondeu em um minuto. A chamada continua
            registrada.
          </p>
        </Desfecho>
      )}

      {etapa !== "setor" && etapa !== "dados" && (
        <Link
          href="/"
          className="mt-auto text-center text-sm font-medium text-suave underline decoration-dotted underline-offset-4"
        >
          Voltar ao início
        </Link>
      )}
    </main>
  );
}
