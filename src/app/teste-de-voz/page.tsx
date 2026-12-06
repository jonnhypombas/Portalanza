"use client";

/**
 * Página de teste da voz, para rodar no celular de quem está com problema.
 *
 * São três perguntas, uma por vez, e no fim um código curto para a pessoa
 * ler por telefone ou mandar por mensagem. Cada etapa testa uma coisa só,
 * para o problema ficar isolado: alto-falante, microfone e rede.
 */

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Cabecalho } from "@/components/Cabecalho";
import {
  capturarMicrofone,
  temTurn,
  testarRede,
  type Diagnostico,
} from "@/lib/chamada";

type Resposta = "sim" | "nao" | null;

const botao =
  "w-full rounded-xl bg-brand px-5 py-4 text-base font-semibold text-white shadow-sm transition active:scale-[0.99] disabled:opacity-40";
const botaoClaro =
  "w-full rounded-xl border border-black/15 bg-white px-5 py-4 text-base font-semibold text-foreground/70 transition active:scale-[0.99]";
const cartao = "rounded-2xl border border-black/10 bg-white p-5 shadow-sm";

function Passo({
  numero,
  titulo,
  children,
}: {
  numero: number;
  titulo: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cartao}>
      <h2 className="flex items-center gap-3 text-lg font-semibold">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand text-sm text-white">
          {numero}
        </span>
        {titulo}
      </h2>
      <div className="mt-4 flex flex-col gap-3">{children}</div>
    </section>
  );
}

function Veredito({ ok, texto }: { ok: boolean; texto: string }) {
  return (
    <p
      className={`rounded-xl px-4 py-3 text-sm font-medium ${
        ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"
      }`}
    >
      {ok ? "✓ " : "✕ "}
      {texto}
    </p>
  );
}

export default function TesteDeVoz() {
  // ------------------------------------------------------------ alto-falante
  const [tocou, setTocou] = useState(false);
  const [ouviu, setOuviu] = useState<Resposta>(null);

  function tocarApito() {
    const Contexto =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Contexto) return;
    const contexto = new Contexto();
    void contexto.resume();
    const agora = contexto.currentTime;
    const volume = contexto.createGain();
    volume.connect(contexto.destination);
    volume.gain.setValueAtTime(0, agora);
    volume.gain.linearRampToValueAtTime(0.25, agora + 0.05);
    volume.gain.setValueAtTime(0.25, agora + 1.2);
    volume.gain.linearRampToValueAtTime(0, agora + 1.3);
    const oscilador = contexto.createOscillator();
    oscilador.frequency.value = 660;
    oscilador.connect(volume);
    oscilador.start(agora);
    oscilador.stop(agora + 1.3);
    window.setTimeout(() => void contexto.close(), 1800);
    setTocou(true);
  }

  // --------------------------------------------------------------- microfone
  const [micEstado, setMicEstado] = useState<"parado" | "ligado" | "negado">(
    "parado",
  );
  const [nivel, setNivel] = useState(0);
  const [picoMic, setPicoMic] = useState(0);
  const microfoneRef = useRef<MediaStream | null>(null);
  const pararMedidorRef = useRef<(() => void) | null>(null);

  useEffect(
    () => () => {
      pararMedidorRef.current?.();
      microfoneRef.current?.getTracks().forEach((f) => f.stop());
    },
    [],
  );

  async function testarMicrofone() {
    const microfone = await capturarMicrofone();
    microfoneRef.current = microfone;
    if (!microfone) {
      setMicEstado("negado");
      return;
    }
    setMicEstado("ligado");

    const Contexto =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Contexto) return;

    const contexto = new Contexto();
    void contexto.resume();
    const analisador = contexto.createAnalyser();
    analisador.fftSize = 512;
    contexto.createMediaStreamSource(microfone).connect(analisador);
    const amostras = new Uint8Array(analisador.frequencyBinCount);

    let rodando = true;
    const medir = () => {
      if (!rodando) return;
      analisador.getByteTimeDomainData(amostras);
      let maior = 0;
      for (const amostra of amostras) {
        maior = Math.max(maior, Math.abs(amostra - 128));
      }
      const valor = Math.min(100, Math.round((maior / 90) * 100));
      setNivel(valor);
      setPicoMic((pico) => Math.max(pico, valor));
      requestAnimationFrame(medir);
    };
    medir();

    pararMedidorRef.current = () => {
      rodando = false;
      void contexto.close();
    };
  }

  // -------------------------------------------------------------------- rede
  const [rede, setRede] = useState<Diagnostico | null>(null);
  const [testandoRede, setTestandoRede] = useState(false);

  async function testarAInternet() {
    setTestandoRede(true);
    setRede(await testarRede());
    setTestandoRede(false);
  }

  // ------------------------------------------------------------------ código
  const codigo = [
    `SOM:${ouviu === "sim" ? "ok" : ouviu === "nao" ? "FALHOU" : "-"}`,
    `MIC:${
      micEstado === "negado"
        ? "NEGADO"
        : micEstado === "parado"
          ? "-"
          : picoMic > 12
            ? "ok"
            : "MUDO"
    }`,
    rede
      ? `REDE:${rede.local}/${rede.publico}/${rede.retransmissor}`
      : "REDE:-",
    `TURN:${temTurn ? "sim" : "nao"}`,
  ].join("  ");

  const completo = ouviu !== null && micEstado !== "parado" && rede !== null;

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-5 py-8">
      <Cabecalho
        titulo="Teste da voz"
        subtitulo="Três testes rápidos para descobrir por que a chamada não sai. Faça em cada celular."
        voltarPara="/"
      />

      <Passo numero={1} titulo="O som do celular">
        <p className="text-sm text-foreground/65">
          Deixe o volume no máximo e tire do silencioso. No iPhone, confira a
          chavinha na lateral.
        </p>
        <button type="button" onClick={tocarApito} className={botao}>
          {tocou ? "Tocar de novo" : "Tocar um apito"}
        </button>
        {tocou && ouviu === null && (
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setOuviu("sim")}
              className={botaoClaro}
            >
              Ouvi
            </button>
            <button
              type="button"
              onClick={() => setOuviu("nao")}
              className={botaoClaro}
            >
              Não ouvi
            </button>
          </div>
        )}
        {ouviu === "sim" && <Veredito ok texto="O alto-falante funciona." />}
        {ouviu === "nao" && (
          <Veredito
            ok={false}
            texto="O problema é o som do aparelho, não a chamada: volume, silencioso ou um fone conectado."
          />
        )}
      </Passo>

      <Passo numero={2} titulo="O microfone">
        <p className="text-sm text-foreground/65">
          Toque no botão, autorize o microfone e fale alto. A barra precisa se
          mexer.
        </p>
        <button
          type="button"
          onClick={() => void testarMicrofone()}
          className={botao}
          disabled={micEstado === "ligado"}
        >
          {micEstado === "ligado" ? "Ouvindo você…" : "Testar o microfone"}
        </button>

        {micEstado === "ligado" && (
          <>
            <div
              className="h-5 w-full overflow-hidden rounded-full bg-black/10"
              role="meter"
              aria-label="Volume da sua voz"
              aria-valuenow={nivel}
            >
              <div
                className="h-full rounded-full bg-emerald-500 transition-[width] duration-75"
                style={{ width: `${nivel}%` }}
              />
            </div>
            <Veredito
              ok={picoMic > 12}
              texto={
                picoMic > 12
                  ? "O microfone está captando sua voz."
                  : "Ainda não captou nada. Fale mais alto, bem perto do aparelho."
              }
            />
          </>
        )}
        {micEstado === "negado" && (
          <Veredito
            ok={false}
            texto="O celular não liberou o microfone. Nas configurações do navegador, autorize o microfone para este site."
          />
        )}
      </Passo>

      <Passo numero={3} titulo="A rede">
        <p className="text-sm text-foreground/65">
          Verifica se este celular consegue abrir caminho para o outro. Demora
          uns 8 segundos.
        </p>
        <button
          type="button"
          onClick={() => void testarAInternet()}
          className={botao}
          disabled={testandoRede}
        >
          {testandoRede ? "Testando…" : "Testar a rede"}
        </button>

        {rede && (
          <>
            <Veredito
              ok={rede.publico > 0}
              texto={
                rede.publico > 0
                  ? "Este celular enxerga a internet para chamadas."
                  : "Esta rede bloqueia chamadas de voz. Troque de Wi-Fi ou use os dados do celular."
              }
            />
            {rede.publico > 0 && rede.retransmissor === 0 && (
              <Veredito
                ok={false}
                texto="Não há servidor de retransmissão. Dois celulares no 4G provavelmente não vão se ouvir — é o que falta contratar."
              />
            )}
            {rede.retransmissor > 0 && (
              <Veredito ok texto="O retransmissor respondeu." />
            )}
          </>
        )}
      </Passo>

      <section className={cartao}>
        <h2 className="text-lg font-semibold">Resultado</h2>
        <p className="mt-2 text-sm text-foreground/65">
          {completo
            ? "Mande este código para quem cuida do sistema."
            : "Faça os três testes acima para completar o código."}
        </p>
        <p className="mt-3 select-all rounded-xl bg-black/5 px-4 py-3 text-center font-mono text-sm tracking-tight">
          {codigo}
        </p>
      </section>

      <Link
        href="/"
        className="mt-auto text-center text-sm font-medium text-foreground/50 underline decoration-dotted"
      >
        Voltar ao início
      </Link>
    </main>
  );
}
