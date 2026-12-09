"use client";

import { useEffect, useRef, useState } from "react";
import {
  DoorOpen,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Volume2,
  X,
} from "lucide-react";
import type { EntradaDaCamera } from "@/lib/chamada";
import type { Visita } from "@/lib/portaria";

export type EstadoVoz = "conectando" | "falando" | "sem-voz";

/**
 * Fundo das telas de chamada: escuro, como um telefone tocando, com um
 * clarão atrás do rosto para a tela não ficar um retângulo chapado.
 */
/**
 * A tela de chamada sem o espaçamento de baixo, porque a tela de conversa
 * precisa que o bloco de botões encoste no fim e fique grudado lá.
 */
const fundoChamadaBase =
  "fixed inset-0 z-50 flex flex-col items-center bg-noite bg-[radial-gradient(60rem_38rem_at_50%_22%,rgba(255,255,255,0.09),transparent_70%)] px-6 pt-12";

const fundoChamada = `${fundoChamadaBase} pb-12`;

function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/);
  const primeira = partes[0]?.[0] ?? "?";
  const ultima = partes.length > 1 ? partes[partes.length - 1][0] : "";
  return (primeira + ultima).toUpperCase();
}

function relogio(segundos: number): string {
  const m = Math.floor(segundos / 60)
    .toString()
    .padStart(2, "0");
  const s = (segundos % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

/**
 * Mostra o visitante ao vivo, pela câmera dele.
 *
 * O vídeo vai só numa direção: quem atende vê, e não é visto.
 *
 * Fica GRANDE, e não do tamanho da foto: o serviço desta tela é decidir se
 * abre o portão olhando para a pessoa, e num círculo de 112 pixels não se
 * reconhece ninguém. Ocupa a largura toda que a tela permite, até 20rem, e
 * no máximo 40% da altura, para não empurrar o resto para fora em celular
 * pequeno. Como o corte é `object-cover`, em tela baixa ele só apara as
 * beiradas em vez de encolher o rosto.
 */
function AoVivo({ video, nome }: { video: MediaStream; nome: string }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  /**
   * O canal de vídeo foi combinado e o quadro continua vazio.
   *
   * Acontece quando a combinação fecha mas os dados não passam — é o caso
   * de a rede deixar a voz passar e barrar o vídeo. Sem este aviso a tela
   * fica um retângulo preto e parece defeito do site.
   */
  const [semImagem, setSemImagem] = useState(false);

  useEffect(() => {
    const elemento = videoRef.current;
    if (!elemento) return;
    elemento.srcObject = video;
    setSemImagem(false);
    const prazo = window.setTimeout(
      () => setSemImagem(!elemento.videoWidth),
      8000,
    );

    // Sem som: o áudio da conversa sai pelo <audio> do painel. Dois
    // elementos tocando a mesma voz dão eco.
    //
    // E `play()` é tentado de novo a cada vez que o elemento ganha dado
    // novo: no iPhone a primeira tentativa pode ser recusada porque ainda
    // não havia imagem para tocar, e uma recusa engolida em silêncio deixa
    // o quadro preto para sempre.
    const tocar = () => {
      void elemento.play().catch(() => {});
      if (elemento.videoWidth) setSemImagem(false);
    };
    tocar();
    elemento.addEventListener("loadedmetadata", tocar);
    elemento.addEventListener("canplay", tocar);
    elemento.addEventListener("resize", tocar);
    return () => {
      window.clearTimeout(prazo);
      elemento.removeEventListener("loadedmetadata", tocar);
      elemento.removeEventListener("canplay", tocar);
      elemento.removeEventListener("resize", tocar);
    };
  }, [video]);

  return (
    <span className="relative w-full max-w-[20rem]">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        aria-label={`Vídeo ao vivo de ${nome}`}
        className="aspect-square max-h-[40vh] w-full rounded-3xl bg-black/40 object-cover ring-1 ring-inset ring-white/20"
      />
      <span
        className={`absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-wide text-white shadow-botao ${
          semImagem ? "bg-amber-500" : "bg-brand"
        }`}
      >
        {semImagem ? "imagem não chegou" : "ao vivo"}
      </span>
    </span>
  );
}

/**
 * O rosto e os dados de quem está chamando.
 *
 * Três níveis, do melhor para o pior, porque cada um pode faltar:
 *
 *   1. vídeo ao vivo, se o visitante tem câmera e a conversa já conectou;
 *   2. a foto tirada no portão, que já está lá quando a portaria toca;
 *   3. as iniciais do nome, que é como era antes de tudo isso.
 *
 * O ponto todo da tela é este: quem atende decide se abre o portão olhando
 * para a pessoa.
 */
/**
 * Por que não há vídeo ao vivo nesta chamada, em uma linha.
 *
 * Só aparece na tela de conversa, e só enquanto a imagem não veio. Serve
 * para a portaria não ficar olhando a foto achando que é a câmera, e para
 * dar de saber onde o caminho se fechou quando alguém reclamar: sem isto,
 * "o visitante não ligou a câmera" e "ligou e a imagem não chegou" dão
 * exatamente a mesma tela, e têm causas opostas.
 */
function SemVideo({ combinado }: { combinado: boolean | null }) {
  const texto =
    combinado === null
      ? "conectando o vídeo…"
      : combinado
        ? "vídeo combinado, imagem ainda não chegou"
        : "o visitante não ligou a câmera — esta é a foto do portão";
  return <p className="text-xs text-white/40">{texto}</p>;
}

function Identificacao({
  visita,
  foto,
  video,
  videoCombinado,
  mostrarPorQueSemVideo = false,
}: {
  visita: Visita;
  foto?: string | null;
  video?: MediaStream | null;
  videoCombinado?: boolean | null;
  /** Só a tela de conversa explica a falta do vídeo; a de toque, não. */
  mostrarPorQueSemVideo?: boolean;
}) {
  return (
    <>
      {video ? (
        <AoVivo video={video} nome={visita.nome} />
      ) : foto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={foto}
          alt={`Foto de ${visita.nome}, tirada no portão`}
          className="h-28 w-28 rounded-full object-cover ring-2 ring-inset ring-white/25"
        />
      ) : (
        <span className="flex h-28 w-28 items-center justify-center rounded-full bg-white/15 text-4xl font-semibold text-white">
          {iniciais(visita.nome)}
        </span>
      )}
      {!video && mostrarPorQueSemVideo && (
        <SemVideo combinado={videoCombinado ?? null} />
      )}
      <div className="text-center">
        <h1 className="text-3xl font-semibold tracking-tight text-white">
          {visita.nome}
        </h1>
        {visita.empresa && (
          <p className="mt-1 text-lg text-white/70">{visita.empresa}</p>
        )}
      </div>
      <p className="max-w-sm rounded-2xl bg-white/10 px-5 py-4 text-center text-base leading-relaxed text-white/90">
        {visita.motivo}
      </p>
    </>
  );
}

// -------------------------------------------------------------- tocando

type PropsRecebendo = {
  visita: Visita;
  /** Endereço temporário da selfie. Null enquanto ela não subiu. */
  foto?: string | null;
  segundos: number;
  aoAceitar: () => void;
  aoRecusar: () => void;
};

export function ChamadaRecebida({
  visita,
  foto,
  segundos,
  aoAceitar,
  aoRecusar,
}: PropsRecebendo) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Chamada de ${visita.nome} na portaria`}
      className={fundoChamada}
    >
      <div className="flex flex-1 flex-col items-center justify-center gap-5">
        <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.2em] text-white/55">
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
          </span>
          Chamada na portaria
        </p>
        {/* Sem vídeo aqui de propósito: enquanto toca, a chamada ainda não
            conectou e não existe imagem ao vivo. Quem atende vê a foto que o
            visitante tirou no portão, e o vídeo entra quando ele aceita. */}
        <Identificacao visita={visita} foto={foto} />
        <p className="text-sm tabular-nums text-white/45">
          tocando há {relogio(segundos)}
        </p>
      </div>

      <div className="mt-8 flex w-full max-w-xs shrink-0 items-start justify-between">
        <button
          type="button"
          onClick={aoRecusar}
          className="flex flex-col items-center gap-2"
        >
          <span className="grid h-20 w-20 place-items-center rounded-full bg-red-600 text-white shadow-flutuante transition active:scale-95">
            <X size={30} strokeWidth={3} aria-hidden />
          </span>
          <span className="text-sm font-medium text-white/70">Recusar</span>
        </button>

        <button
          type="button"
          onClick={aoAceitar}
          className="flex flex-col items-center gap-2"
        >
          <span className="grid h-20 w-20 animate-bounce place-items-center rounded-full bg-emerald-500 text-white shadow-flutuante transition active:scale-95">
            <Phone size={28} strokeWidth={2.4} aria-hidden />
          </span>
          <span className="text-sm font-medium text-white/70">Aceitar</span>
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------ em conversa

type PropsEmChamada = {
  visita: Visita;
  foto?: string | null;
  /** A câmera do visitante, quando ele tem e autoriza. */
  video?: MediaStream | null;
  /** O visitante combinou mandar vídeo? Null enquanto não se sabe. */
  videoCombinado?: boolean | null;
  estadoVoz: EstadoVoz;
  segundos: number;
  mudo: boolean;
  ocupado: boolean;
  precisaToque: boolean;
  aoLiberarSom: () => void;
  aoAlternarMudo: () => void;
  aoLiberar: () => void;
  aoRecusar: () => void;
  aoEncerrar: () => void;
};

const rotuloVoz: Record<EstadoVoz, string> = {
  conectando: "Conectando a voz…",
  falando: "Em conversa",
  "sem-voz": "Sem voz nesta rede",
};

/**
 * O iPhone pode recusar tocar o áudio sozinho. Quando isso acontece, só um
 * toque da pessoa libera o som, então a tela precisa pedir esse toque.
 */
function LiberarSom({ aoTocar }: { aoTocar: () => void }) {
  return (
    <button
      type="button"
      onClick={aoTocar}
      className="flex w-full max-w-sm items-center justify-center gap-2.5 rounded-2xl bg-amber-400 px-5 py-4 text-base font-bold text-amber-950 shadow-flutuante transition active:scale-[0.99]"
    >
      <Volume2 size={20} strokeWidth={2.4} aria-hidden />
      Toque aqui para ouvir
    </button>
  );
}

function AvisoSemVoz({ comTelefone }: { comTelefone: boolean }) {
  return (
    <p className="max-w-sm rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-center text-sm text-amber-200">
      A voz não conectou nesta rede.{" "}
      {comTelefone
        ? "Use o botão de ligar abaixo para falar pelo telefone."
        : "Fale pelo telefone fixado no portão."}
    </p>
  );
}

export function ChamadaEmAndamento({
  visita,
  foto,
  video,
  videoCombinado,
  estadoVoz,
  segundos,
  mudo,
  ocupado,
  precisaToque,
  aoLiberarSom,
  aoAlternarMudo,
  aoLiberar,
  aoRecusar,
  aoEncerrar,
}: PropsEmChamada) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Conversa com ${visita.nome}`}
      className={`${fundoChamadaBase} overflow-y-auto`}
    >
      <div className="flex flex-1 flex-col items-center justify-center gap-5 py-6">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-emerald-400">
          {rotuloVoz[estadoVoz]}
        </p>
        <Identificacao
          visita={visita}
          foto={foto}
          video={video}
          videoCombinado={videoCombinado}
          mostrarPorQueSemVideo
        />
        <p className="text-sm tabular-nums text-white/45">
          {relogio(segundos)}
        </p>

        {estadoVoz === "sem-voz" && <AvisoSemVoz comTelefone />}
        {precisaToque && <LiberarSom aoTocar={aoLiberarSom} />}
      </div>

      {/*
        Grudado no fim da tela: com o vídeo grande o conteúdo de cima passa
        a não caber em celular pequeno, e o botão de abrir o portão não pode
        depender de alguém pensar em rolar a tela. O degradê é para o vídeo
        não aparecer por baixo dos botões enquanto rola.
      */}
      <div className="sticky bottom-0 flex w-full max-w-sm shrink-0 flex-col gap-3 bg-gradient-to-t from-noite from-60% to-transparent pb-10 pt-6">
        <button
          type="button"
          onClick={aoLiberar}
          disabled={ocupado}
          className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-emerald-500 px-5 py-5 text-lg font-bold text-white shadow-flutuante transition active:scale-[0.99] disabled:opacity-50"
        >
          <DoorOpen size={22} strokeWidth={2.3} aria-hidden />
          Abrir portão e liberar entrada
        </button>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={aoAlternarMudo}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-white/20 px-4 py-3.5 text-sm font-semibold text-white/80 transition active:scale-[0.99]"
          >
            {mudo ? (
              <MicOff size={17} aria-hidden />
            ) : (
              <Mic size={17} aria-hidden />
            )}
            {mudo ? "Ativar som" : "Silenciar"}
          </button>
          <a
            href={`tel:${visita.telefone.replace(/[^\d+]/g, "")}`}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-white/20 px-4 py-3.5 text-sm font-semibold text-white/80 transition active:scale-[0.99]"
          >
            <Phone size={17} aria-hidden />
            Ligar
          </a>
        </div>

        <button
          type="button"
          onClick={aoRecusar}
          disabled={ocupado}
          className="w-full rounded-2xl border border-red-400/50 px-5 py-3.5 text-base font-semibold text-red-300 transition active:scale-[0.99] disabled:opacity-50"
        >
          Recusar entrada
        </button>

        <button
          type="button"
          onClick={aoEncerrar}
          className="w-full px-5 py-2 text-sm font-medium text-white/45"
        >
          Encerrar a conversa sem decidir
        </button>
      </div>
    </div>
  );
}

// --------------------------------------------- lado do visitante: chamando

function Circulo({ texto }: { texto: string }) {
  return (
    <span className="flex h-28 w-28 items-center justify-center rounded-full bg-white/15 text-3xl font-semibold text-white">
      {texto}
    </span>
  );
}

function BotaoEncerrar({
  rotulo,
  aoTocar,
}: {
  rotulo: string;
  aoTocar: () => void;
}) {
  return (
    <button
      type="button"
      onClick={aoTocar}
      className="flex flex-col items-center gap-2"
    >
      <span className="grid h-20 w-20 place-items-center rounded-full bg-red-600 text-white shadow-flutuante transition active:scale-95">
        <PhoneOff size={28} strokeWidth={2.4} aria-hidden />
      </span>
      <span className="text-sm font-medium text-white/70">{rotulo}</span>
    </button>
  );
}

export function ChamadaSaindo({
  setor,
  segundos,
  aoCancelar,
}: {
  setor: string;
  segundos: number;
  aoCancelar: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Chamando ${setor}`}
      className={fundoChamada}
    >
      <div className="flex flex-1 flex-col items-center justify-center gap-5">
        <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.2em] text-white/55">
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-brand" />
          </span>
          Chamando
        </p>
        <Circulo texto={setor.slice(0, 2).toUpperCase()} />
        <h1 className="text-center text-3xl font-semibold tracking-tight text-white">
          {setor}
        </h1>
        <p className="text-base text-white/65">Aguarde no portão</p>
        <p className="text-sm tabular-nums text-white/40">
          chamando há {relogio(segundos)}
        </p>
      </div>

      <div className="mt-8 shrink-0">
        <BotaoEncerrar rotulo="Cancelar" aoTocar={aoCancelar} />
      </div>
    </div>
  );
}

// ------------------------------------------- lado do visitante: em conversa

/**
 * A própria imagem do visitante, pequena, enquanto ele fala.
 *
 * Existe por dois motivos. O primeiro é honestidade: ninguém deve ser
 * filmado sem perceber, e quem está no portão tem o direito de ver que o
 * rosto dele está indo ao vivo para dentro da obra. O segundo é prático: é
 * assim que a pessoa enquadra o rosto, em vez de mandar imagem do chão.
 */
function MinhaImagem({ camera }: { camera: MediaStream }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const elemento = videoRef.current;
    if (!elemento) return;
    elemento.srcObject = camera;
    void elemento.play().catch(() => {});
  }, [camera]);

  return (
    <div className="flex flex-col items-center gap-2">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        aria-label="A sua imagem, como a obra está vendo"
        // Espelhado, para a pessoa se ver como se olhasse num espelho.
        className="h-24 w-24 -scale-x-100 rounded-2xl bg-black/40 object-cover ring-1 ring-inset ring-white/20"
      />
      <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
        sua câmera está ligada
      </p>
    </div>
  );
}

export function ConversaVisitante({
  setor,
  segundos,
  mudo,
  semMicrofone,
  camera,
  entradaDaCamera,
  estadoVoz,
  precisaToque,
  aoLiberarSom,
  aoAlternarMudo,
  aoEncerrar,
}: {
  setor: string;
  segundos: number;
  mudo: boolean;
  semMicrofone: boolean;
  /** A câmera do visitante, quando ligou. Null = chamada só de voz. */
  camera?: MediaStream | null;
  /** Onde a câmera parou, quando não ligou. */
  entradaDaCamera?: EntradaDaCamera | null;
  estadoVoz: EstadoVoz;
  precisaToque: boolean;
  aoLiberarSom: () => void;
  aoAlternarMudo: () => void;
  aoEncerrar: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Em conversa com ${setor}`}
      className={fundoChamada}
    >
      <div className="flex flex-1 flex-col items-center justify-center gap-5">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-emerald-400">
          {setor} atendeu
        </p>
        {camera ? (
          <MinhaImagem camera={camera} />
        ) : (
          <Circulo texto={setor.slice(0, 2).toUpperCase()} />
        )}
        <h1 className="text-center text-2xl font-semibold tracking-tight text-white">
          {estadoVoz === "conectando" ? "Conectando a voz…" : "Fale agora"}
        </h1>
        {/* O texto muda com a câmera, e não é detalhe: "encoste no ouvido"
            e "mostre o rosto" são posições opostas do mesmo aparelho. Com
            câmera, pedir o celular à frente do rosto é o que faz a imagem
            servir para alguma coisa. */}
        <p className="max-w-xs text-center text-base text-white/65">
          {camera
            ? "Segure o celular à frente do rosto e fale no viva-voz, para a obra ver você."
            : "Encoste o celular no ouvido, como numa ligação, e diga o que você precisa."}
        </p>
        <p className="text-sm tabular-nums text-white/40">{relogio(segundos)}</p>

        {estadoVoz === "sem-voz" && <AvisoSemVoz comTelefone={false} />}
        {precisaToque && <LiberarSom aoTocar={aoLiberarSom} />}

        {semMicrofone && (
          <p className="max-w-sm rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-center text-sm text-amber-200">
            Seu microfone não foi liberado: você ouve, mas não é ouvido.
          </p>
        )}

        {/* Quando a câmera não entra, a conversa continua por voz e a obra
            vê a foto do portão. Dizer isso em voz alta evita a pessoa achar
            que está sendo vista, e diz de que lado o caminho se fechou. */}
        {!camera && entradaDaCamera && entradaDaCamera !== "ok" && (
          <p className="max-w-xs text-center text-xs text-white/40">
            {entradaDaCamera === "sem-camera"
              ? "Sua câmera não foi liberada: a obra está vendo a foto que você tirou."
              : entradaDaCamera === "sem-canal"
                ? "Esta chamada é só de voz: a obra está vendo a foto que você tirou."
                : "A câmera não entrou nesta chamada: a obra está vendo a foto que você tirou."}
          </p>
        )}
      </div>

      <div className="mt-8 flex shrink-0 flex-col items-center gap-5">
        {!semMicrofone && (
          <button
            type="button"
            onClick={aoAlternarMudo}
            className="flex items-center gap-2 rounded-2xl border border-white/20 px-6 py-3 text-sm font-semibold text-white/80 transition active:scale-[0.99]"
          >
            {mudo ? (
              <MicOff size={17} aria-hidden />
            ) : (
              <Mic size={17} aria-hidden />
            )}
            {mudo ? "Ativar microfone" : "Silenciar microfone"}
          </button>
        )}
        <BotaoEncerrar rotulo="Encerrar" aoTocar={aoEncerrar} />
      </div>
    </div>
  );
}

// ------------------------------------------------------------ confirmação

export function PortaoLiberado({
  visita,
  aoFechar,
}: {
  visita: Visita;
  aoFechar: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-emerald-700 px-6 text-center"
    >
      <span className="flex h-24 w-24 items-center justify-center rounded-full bg-white/20 text-5xl font-bold text-white">
        ✓
      </span>
      <div aria-live="polite">
        <h1 className="text-3xl font-semibold tracking-tight text-white">
          Entrada liberada
        </h1>
        <p className="mt-2 text-lg text-white/85">{visita.nome}</p>
      </div>
      <p className="max-w-sm rounded-xl border border-white/30 bg-white/10 px-4 py-3 text-sm text-white/85">
        O comando de abrir ficou registrado, mas ainda não há portão ligado ao
        sistema. Quando o equipamento for instalado, este botão abre o portão
        de verdade.
      </p>
      <button
        type="button"
        onClick={aoFechar}
        className="rounded-xl bg-white px-6 py-3.5 text-base font-semibold text-emerald-800 shadow-sm transition active:scale-[0.99]"
      >
        Voltar ao painel
      </button>
    </div>
  );
}
