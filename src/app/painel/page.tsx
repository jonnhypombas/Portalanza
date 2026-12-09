"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { BellRing, DoorOpen, LogOut, Users } from "lucide-react";
import { Marca } from "@/components/Marca";
import {
  Aviso,
  Avatar,
  Botao,
  Etiqueta,
  TituloSecao,
  Vazio,
} from "@/components/ui";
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
  servidoresDeVoz,
  criarConexao,
  vaiReceberVideo,
  encerrarConexao,
  ligarAudio,
  type Canal,
  type Sinal,
} from "@/lib/chamada";
import { tocar } from "@/lib/toque";
import { desbloquearSom, prepararSomNaPrimeiraInteracao } from "@/lib/som";
import {
  assinarVisitas,
  decidirVisita,
  horaCurta,
  listarVisitas,
  recadoDaDecisao,
  sair,
  sessaoAtual,
  urlDaSelfie,
  type Decisao,
  type Funcionario,
  type Visita,
} from "@/lib/portaria";
import { Avisos } from "@/components/Avisos";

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
  /**
   * O que impediu de abrir o painel, quando não foi falta de login.
   *
   * Antes isto não existia e qualquer tropeço virava "vai para a tela de
   * entrar". Ver o comentário de `sessaoAtual` em src/lib/portaria.ts: o
   * sintoma na obra era o aplicativo "deslogando sozinho".
   */
  const [problema, setProblema] = useState<
    "sem-resposta" | "sem-funcionario" | null
  >(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  /** Por que o banco não aceitou a última decisão. Null = nada a dizer. */
  const [recusa, setRecusa] = useState<string | null>(null);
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

  /**
   * As fotos dos visitantes, por id da visita.
   *
   * O balde é privado, então cada foto precisa de um endereço assinado.
   * E ela sobe logo DEPOIS de a chamada começar a tocar, para que a
   * portaria toque na mesma hora — por isso pode não estar lá na primeira
   * tentativa, e a busca se repete por alguns segundos. Enquanto não vem,
   * a tela mostra as iniciais.
   */
  const [fotos, setFotos] = useState<Record<string, string>>({});

  /**
   * O vídeo ao vivo do visitante, quando ele tem câmera e autoriza.
   *
   * Não substitui a foto: a foto aparece já no toque, antes de a chamada
   * conectar, e continua valendo quando o visitante não tem câmera. O vídeo
   * entra por cima depois que a conversa começa.
   */
  /**
   * O visitante combinou mandar vídeo? Lido da combinação, não da imagem.
   * É o que separa "ele não ligou a câmera" de "ligou e nada chegou".
   */
  const [videoCombinado, setVideoCombinado] = useState<boolean | null>(null);
  const [videoDoVisitante, setVideoDoVisitante] = useState<MediaStream | null>(
    null,
  );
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

  // A chamada chega sozinha: o som precisa já estar liberado quando chegar.
  useEffect(() => prepararSomNaPrimeiraInteracao(), []);

  /**
   * Abre o painel, insistindo quando o banco não responde.
   *
   * As cinco tentativas de 3 segundos existem para o elevador e o subsolo:
   * é lá que o 4G cai justo quando a tela está abrindo. Só `sem-login`
   * manda digitar senha de novo — e `sem-login` é uma resposta do próprio
   * celular, que não depende de internet para ser verdade.
   */
  useEffect(() => {
    let ativo = true;
    let tentativas = 0;

    const tentar = async () => {
      const sessao = await sessaoAtual();
      if (!ativo) return;

      if (sessao.estado === "ok") {
        setFuncionario(sessao.funcionario);
        setProblema(null);
        await recarregar();
        if (ativo) setCarregando(false);
        return;
      }

      if (sessao.estado === "sem-login") {
        router.replace("/entrar");
        return;
      }

      if (sessao.estado === "sem-funcionario") {
        setProblema("sem-funcionario");
        setCarregando(false);
        return;
      }

      tentativas += 1;
      if (tentativas < 5) {
        window.setTimeout(() => {
          if (ativo) void tentar();
        }, 3000);
        return;
      }
      setProblema("sem-resposta");
      setCarregando(false);
    };

    void tentar();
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

  /**
   * Chamada parada de pé há tempo demais não é chamada: é fantasma.
   *
   * O visitante desiste sozinho em 60 segundos e a tela dele avisa que
   * ninguém atendeu. Mas se o celular dele morrer antes disso — bateria,
   * sinal, navegador fechado — ninguém encerra nada e a visita fica
   * "chamando" NO BANCO PARA SEMPRE, tocando no painel da portaria dias
   * depois. Pior: a tela mostra a chamada mais antiga primeiro, então uma
   * dessas fantasmas fica na frente de quem está de verdade no portão, e
   * quem atende abre conversa com alguém que foi embora.
   *
   * 90 segundos dá folga sobre os 60 do visitante e nada além disso.
   */
  const aindaTocando = (v: Visita) =>
    agora - new Date(v.criada_em).getTime() < 90_000;

  const chamandoVoce = funcionario
    ? visitas.filter(
        (v) =>
          v.status === "chamando" &&
          v.setor_id === funcionario.setor_id &&
          aindaTocando(v) &&
          !desistiram.includes(v.id),
      )
    : [];
  const outrasChamadas = funcionario
    ? visitas.filter(
        (v) =>
          v.status === "chamando" &&
          v.setor_id !== funcionario.setor_id &&
          aindaTocando(v),
      )
    : [];
  const dentro = visitas.filter((v) => v.status === "dentro");
  const liberadosPorVoce = funcionario
    ? visitas.filter((v) => v.autorizada_por === funcionario.id)
    : [];

  // A chamada mais antiga toma a tela inteira, como um telefone tocando.
  const recebendo =
    !emChamada && !liberada ? (chamandoVoce[0] ?? null) : null;

  // Quem está na tela agora, só o id e se tem foto.
  //
  // ATENÇÃO: o efeito abaixo depende destes dois valores, e não dos objetos
  // `recebendo`/`emChamada`. Isso não é estilo, é o conserto de um bug:
  // aqueles objetos são recriados a cada evento do tempo real, então o
  // efeito rodava de novo, a limpeza matava a cadeia de tentativas e a
  // execução nova desistia por achar que a foto já havia sido pedida. A
  // foto só aparecia se a primeiríssima tentativa achasse o arquivo — o
  // que no teste acontecia (o almoxarife entrava depois) e na obra não.
  // Com um id em texto, o efeito só roda quando a pessoa na tela muda.
  const naTela = recebendo ?? emChamada;
  const idNaTela = naTela?.id ?? null;
  const temSelfieNaTela = naTela?.tem_selfie ?? false;

  // Busca a foto de quem está na tela, insistindo: ela sobe depois que a
  // portaria já começou a tocar, e no 4G da obra isso pode demorar.
  useEffect(() => {
    if (!idNaTela || !temSelfieNaTela) return;

    let valendo = true;
    let tentativas = 0;
    const buscar = async () => {
      const url = await urlDaSelfie(idNaTela);
      if (!valendo) return;
      if (url) {
        setFotos((atuais) => ({ ...atuais, [idNaTela]: url }));
        return;
      }
      tentativas += 1;
      // Vinte tentativas de 1,5 s dão meio minuto, que é mais do que uma
      // chamada toca. Antes eram oito de 1,2 s, e numa conexão ruim a foto
      // chegava depois de a busca já ter desistido.
      if (tentativas < 20) window.setTimeout(buscar, 1500);
    };
    void buscar();

    return () => {
      valendo = false;
    };
  }, [idNaTela, temSelfieNaTela]);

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
    setVideoDoVisitante(null);
    setVideoCombinado(null);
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
      // Encerra também no banco: se o pedido do visitante não chegou, esta
      // é a única coisa que impede a chamada de tocar para sempre. Quem
      // chega aqui atendeu a chamada, então é do setor dela — a função no
      // banco confere isso e recusaria de outro setor.
      await decidirVisita(visita.id, "desistencia");
      await recarregar();
      return;
    }

    const conexao = conexaoRef.current;
    if (!conexao) return;

    if (sinal.tipo === "resposta") {
      // Só aceita resposta enquanto há oferta esperando por uma. Uma segunda
      // resposta — repetida pelo Realtime, ou de uma combinação já fechada —
      // faria o navegador recusar e derrubar a chamada que já estava de pé.
      if (conexao.signalingState !== "have-local-offer") return;
      await conexao.setRemoteDescription(sinal.sdp);
      setVideoCombinado(vaiReceberVideo(conexao));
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
    desbloquearSom();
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

    // A senha do retransmissor é buscada agora, com o id da visita: é ela
    // que faz a voz passar quando os dois lados estão no 4G.
    const { servidores } = await servidoresDeVoz(visita.id);

    const conexao = criarConexao({
      servidores,
      microfone,
      // Pede um canal de vídeo só de recebimento: o visitante mostra o
      // rosto, quem atende não mostra nada. Não pedimos câmera aqui, e a
      // oferta sai declarada como "só recebo vídeo", então o navegador de
      // quem atende nem acende a câmera dele.
      receberVideo: true,
      aoGerarCandidato: (candidato) =>
        canal.enviar({ tipo: "candidato", candidato }),
      aoChegarAudio: (faixa) => {
        void ligarAudio(audioRef.current, faixa).then((tocou) =>
          setPrecisaToque(!tocou),
        );
      },
      aoChegarVideo: (faixa) => setVideoDoVisitante(faixa),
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

    // Sem `offerToReceiveAudio`/`offerToReceiveVideo`: são opções antigas,
    // de antes de existir `addTransceiver`, e aqui são redundantes — a
    // conexão já abre um canal de áudio e um de vídeo por conta própria.
    // Misturar os dois jeitos é o tipo de coisa que cada navegador resolve
    // à sua maneira, e não há por que correr esse risco de graça.
    const oferta = await conexao.createOffer();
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

  /**
   * Manda a decisão e, se o banco recusar, diz por quê.
   *
   * Recusa aqui não é mais só erro de rede: o banco confere o setor. Se a
   * resposta for "outro_setor", quem tocou o botão precisa saber que a
   * visita não é dele — e não ficar olhando um botão que não faz nada.
   */
  async function decidir(
    visita: Visita,
    decisao: Decisao,
    mostrarConfirmacao = false,
  ) {
    if (!funcionario) return;
    setOcupado(visita.id);
    setRecusa(null);
    if (emChamada?.id === visita.id) desligar(true);
    const resultado = await decidirVisita(visita.id, decisao);
    await recarregar();
    setOcupado(null);
    if (!resultado.ok) {
      setRecusa(recadoDaDecisao(resultado));
      return;
    }
    if (mostrarConfirmacao) setLiberada(visita);
  }

  if (problema) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 px-5 py-12">
        <Marca tamanho={56} className="self-center" />
        {problema === "sem-funcionario" ? (
          <Aviso tom="alerta" titulo="Seu login não está ligado a um funcionário.">
            A conta existe, mas ninguém a ligou a um setor desta obra. Quem
            resolve isso é o administrador, no cadastro de funcionários.
          </Aviso>
        ) : (
          <Aviso tom="erro" titulo="Não foi possível falar com o banco.">
            Você continua logado — isto é sinal, não senha. Procure um lugar
            com internet e tente de novo.
          </Aviso>
        )}
        <Botao variante="claro" onClick={() => window.location.reload()}>
          Tentar de novo
        </Botao>
        <button
          type="button"
          onClick={async () => {
            await sair();
            router.replace("/entrar");
          }}
          className="text-center text-sm font-medium text-suave underline decoration-dotted underline-offset-4"
        >
          Sair da conta
        </button>
      </main>
    );
  }

  if (carregando || !funcionario) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-5 px-5">
        <Marca tamanho={56} className="animate-pulse" />
        <p className="text-sm font-medium text-suave">Carregando…</p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-7 px-5 pb-12 pt-8">
      <audio ref={audioRef} autoPlay playsInline className="hidden" />

      {recebendo && (
        <ChamadaRecebida
          visita={recebendo}
          foto={fotos[recebendo.id]}
          segundos={segundosDesde(recebendo.criada_em, agora)}
          aoAceitar={() => void aceitar(recebendo)}
          aoRecusar={() => void decidir(recebendo, "recusar")}
        />
      )}

      {emChamada && (
        <ChamadaEmAndamento
          visita={emChamada}
          foto={fotos[emChamada.id]}
          video={videoDoVisitante}
          videoCombinado={videoCombinado}
          estadoVoz={estadoVoz}
          segundos={
            inicioConversa ? Math.floor((agora - inicioConversa) / 1000) : 0
          }
          mudo={mudo}
          ocupado={ocupado === emChamada.id}
          precisaToque={precisaToque}
          aoLiberarSom={() => void liberarSom()}
          aoAlternarMudo={alternarMudo}
          aoLiberar={() => void decidir(emChamada, "liberar", true)}
          aoRecusar={() => void decidir(emChamada, "recusar")}
          aoEncerrar={() => desligar(true)}
        />
      )}

      {liberada && (
        <PortaoLiberado visita={liberada} aoFechar={() => setLiberada(null)} />
      )}

      {recusa && (
        <Aviso tom="alerta" role="alert">
          {recusa}
        </Aviso>
      )}

      <header className="flex items-center gap-3.5">
        <Marca tamanho={46} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-bold tracking-[-0.02em]">
            {funcionario.nome}
          </h1>
          <p className="truncate text-sm text-suave">
            {nomeSetor(funcionario.setor_id)}
          </p>
        </div>
        <button
          type="button"
          aria-label="Sair da conta"
          onClick={async () => {
            desligar(true);
            await sair();
            router.replace("/entrar");
          }}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-suave transition hover:bg-black/[0.05] hover:text-foreground"
        >
          <LogOut size={20} aria-hidden />
        </button>
      </header>

      <div className="flex items-center gap-5 rounded-3xl bg-gradient-to-br from-brand to-brand-dark p-5 text-white shadow-botao">
        <span className="grid h-16 w-16 shrink-0 place-items-center rounded-3xl bg-white/15">
          <Users size={28} strokeWidth={2.2} aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-5xl font-bold leading-none tabular-nums">
            {dentro.length}
          </p>
          <p className="mt-1.5 text-sm font-semibold leading-snug text-white/85">
            {dentro.length === 1 ? "pessoa dentro" : "pessoas dentro"} da obra
            agora
          </p>
        </div>
      </div>

      {/* Ligar os avisos é a primeira coisa que esta tela tem a oferecer a
          quem acabou de entrar: sem eles, o painel só serve de tela aberta. */}
      <Avisos />

      {chamandoVoce.length > 1 && (
        <p className="flex items-center gap-2.5 rounded-2xl bg-brand-claro px-4 py-3.5 text-sm font-semibold text-brand-dark ring-1 ring-inset ring-brand/15">
          <BellRing size={18} aria-hidden className="shrink-0" />
          Mais {chamandoVoce.length - 1} pessoa
          {chamandoVoce.length > 2 ? "s" : ""} esperando na portaria.
        </p>
      )}

      {chamandoVoce.length === 0 && (
        <Vazio>
          Nenhuma chamada para você no momento.
          <br />
          Deixe esta tela aberta para receber.
        </Vazio>
      )}

      {outrasChamadas.length > 0 && (
        <section className="flex flex-col gap-2">
          <TituloSecao contagem={outrasChamadas.length}>
            Chamando outros setores
          </TituloSecao>
          <ul className="flex flex-col gap-2">
            {outrasChamadas.map((visita) => (
              <li
                key={visita.id}
                className="flex items-center gap-3 rounded-2xl bg-superficie px-4 py-3 text-sm shadow-cartao ring-1 ring-inset ring-black/[0.06]"
              >
                <span className="relative flex h-2 w-2 shrink-0">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand/60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-brand" />
                </span>
                <span className="min-w-0 flex-1 truncate font-semibold">
                  {visita.nome}
                </span>
                <span className="shrink-0 text-xs text-suave">
                  {nomeSetor(visita.setor_id)} · {horaCurta(visita.criada_em)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <TituloSecao contagem={dentro.length}>Dentro da obra</TituloSecao>
        {dentro.length === 0 ? (
          <Vazio>Ninguém dentro da obra agora.</Vazio>
        ) : (
          <ul className="flex flex-col gap-3">
            {dentro.map((visita) => (
              <li
                key={visita.id}
                className="flex flex-col gap-4 rounded-3xl bg-superficie p-5 shadow-cartao ring-1 ring-inset ring-black/[0.06]"
              >
                <div className="flex items-start gap-3.5">
                  <Avatar nome={visita.nome} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold tracking-tight">
                      {visita.nome}
                    </p>
                    <p className="truncate text-sm text-suave">
                      {visita.empresa ?? "Sem empresa"} ·{" "}
                      {nomeSetor(visita.setor_id)}
                    </p>
                    <p className="mt-1 text-xs text-suave">
                      Entrou às {horaCurta(visita.autorizada_em)}
                      {visita.autorizada_por === funcionario.id &&
                        " · liberado por você"}
                    </p>
                  </div>
                </div>
                {/*
                  O botão só aparece para o setor que recebeu a visita. O
                  banco recusa de qualquer jeito (ver a migração 0011), e um
                  botão que o banco vai recusar é pior do que botão nenhum:
                  quem toca acha que registrou e vai embora.
                */}
                {visita.setor_id === funcionario.setor_id ? (
                  <Botao
                    variante="claro"
                    disabled={ocupado === visita.id}
                    onClick={() => void decidir(visita, "saida")}
                  >
                    <DoorOpen size={18} aria-hidden />
                    Liberar saída
                  </Botao>
                ) : (
                  <p className="px-1 text-xs leading-relaxed text-suave">
                    A saída é liberada por {nomeSetor(visita.setor_id)}, que
                    recebeu esta visita.
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <TituloSecao contagem={liberadosPorVoce.length}>
          Liberados por você
        </TituloSecao>
        {liberadosPorVoce.length === 0 ? (
          <Vazio>Você ainda não liberou ninguém.</Vazio>
        ) : (
          <ul className="flex flex-col gap-2">
            {liberadosPorVoce.map((visita) => (
              <li
                key={visita.id}
                className="flex items-center justify-between gap-3 rounded-2xl bg-superficie px-4 py-3 shadow-cartao ring-1 ring-inset ring-black/[0.06]"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">
                    {visita.nome}
                  </span>
                  <span className="block truncate text-xs text-suave">
                    {visita.empresa ?? "Sem empresa"} ·{" "}
                    {horaCurta(visita.autorizada_em)}
                  </span>
                </span>
                <Etiqueta
                  tom={
                    visita.status === "dentro"
                      ? "ok"
                      : visita.status === "saiu"
                        ? "neutro"
                        : "erro"
                  }
                >
                  {visita.status === "dentro"
                    ? "dentro"
                    : visita.status === "saiu"
                      ? `saiu ${horaCurta(visita.saida_em)}`
                      : "recusado"}
                </Etiqueta>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/*
        Qual publicação este aparelho está rodando. Serve para uma coisa só,
        e importante: quando alguém diz que uma função nova não funciona, dá
        para conferir se aquele celular está no código novo. Painel instalado
        na tela inicial fica dias sem rebuscar o código, e aí a função está
        no ar e o aparelho não sabe.
      */}
      <p className="pt-2 text-center text-[11px] text-suave/60">
        versão {process.env.NEXT_PUBLIC_VERSAO ?? "?"}
      </p>
    </main>
  );
}
