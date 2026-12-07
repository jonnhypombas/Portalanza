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
import { Check, Mic, TriangleAlert, Volume2, Wifi, X } from "lucide-react";
import { Cabecalho } from "@/components/Cabecalho";
import { Botao, estiloCartao } from "@/components/ui";
import {
  autorizacaoDoMicrofone,
  liberarMicrofone,
  pedirMicrofone,
  servidoresDeVoz,
  testarRede,
  type Diagnostico,
  type ServidoresDeVoz,
  type MotivoMicrofone,
} from "@/lib/chamada";
import {
  ComoAutorizar,
  DicaDeInstalar,
  recadoDoMicrofone,
} from "@/components/AutorizarMicrofone";
import { apitar, sessaoDeAudioAtual } from "@/lib/som";

type Resposta = "sim" | "nao" | null;

function Passo({
  numero,
  titulo,
  icone,
  children,
}: {
  numero: number;
  titulo: string;
  icone: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className={estiloCartao}>
      <h2 className="flex items-center gap-3.5">
        <span className="relative grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-claro text-brand">
          {icone}
          <span className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-brand text-[0.65rem] font-bold text-white ring-2 ring-superficie">
            {numero}
          </span>
        </span>
        <span className="text-lg font-bold tracking-tight">{titulo}</span>
      </h2>
      <div className="mt-4 flex flex-col gap-3">{children}</div>
    </section>
  );
}

const vereditos = {
  ok: "bg-emerald-50 text-emerald-900 ring-emerald-600/20",
  atencao: "bg-amber-50 text-amber-900 ring-amber-600/25",
  erro: "bg-red-50 text-red-800 ring-red-600/20",
} as const;

function Veredito({
  ok,
  atencao,
  texto,
}: {
  ok?: boolean;
  atencao?: boolean;
  texto: string;
}) {
  const tom = atencao ? "atencao" : ok ? "ok" : "erro";
  return (
    <div
      className={`flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm font-medium leading-relaxed ring-1 ring-inset ${vereditos[tom]}`}
    >
      <span className="mt-0.5 shrink-0" aria-hidden>
        {tom === "ok" ? (
          <Check size={16} strokeWidth={3} />
        ) : tom === "atencao" ? (
          <TriangleAlert size={16} strokeWidth={2.6} />
        ) : (
          <X size={16} strokeWidth={3} />
        )}
      </span>
      {texto}
    </div>
  );
}

export default function TesteDeVoz() {
  // ------------------------------------------------------------ alto-falante
  const [tocou, setTocou] = useState(false);
  const [ouviu, setOuviu] = useState<Resposta>(null);

  const [recusado, setRecusado] = useState(false);
  /** Guardado em estado, e não lido na hora, para não divergir do servidor. */
  const [sessao, setSessao] = useState("-");

  async function tocarApito() {
    setTocou(true);
    setRecusado(!(await apitar()));
    setSessao(sessaoDeAudioAtual());
  }

  // --------------------------------------------------------------- microfone
  const [micEstado, setMicEstado] = useState<"parado" | "ligado" | "negado">(
    "parado",
  );
  const [motivoMic, setMotivoMic] = useState<MotivoMicrofone>("ok");
  const [autorizacao, setAutorizacao] = useState<
    "liberado" | "bloqueado" | "vai-perguntar" | "nao-sei"
  >("nao-sei");
  const [nivel, setNivel] = useState(0);
  const [picoMic, setPicoMic] = useState(0);
  const pararMedidorRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    void autorizacaoDoMicrofone().then(setAutorizacao);
    return () => {
      pararMedidorRef.current?.();
      liberarMicrofone();
    };
  }, []);

  async function testarMicrofone() {
    const { microfone, motivo } = await pedirMicrofone();
    setMotivoMic(motivo);
    setSessao(sessaoDeAudioAtual());
    void autorizacaoDoMicrofone().then(setAutorizacao);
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
  const [turn, setTurn] = useState<ServidoresDeVoz | null>(null);
  const [testandoRede, setTestandoRede] = useState(false);

  async function testarAInternet() {
    setTestandoRede(true);
    setTurn(await servidoresDeVoz());
    setRede(await testarRede());
    setTestandoRede(false);
  }

  // ------------------------------------------------------------------ código
  const codigo = [
    `SOM:${ouviu === "sim" ? "ok" : ouviu === "nao" ? "FALHOU" : "-"}`,
    `MIC:${
      micEstado === "negado"
        ? motivoMic.toUpperCase()
        : micEstado === "parado"
          ? "-"
          : picoMic > 12
            ? "ok"
            : "MUDO"
    }`,
    rede
      ? `REDE:${rede.local}/${rede.publico}/${rede.retransmissor}`
      : "REDE:-",
    `TURN:${
      !turn
        ? "-"
        : turn.temRetransmissor
          ? "sim"
          : turn.configurado
            ? turn.motivo
            : "nao"
    }`,
    `SES:${sessao}`,
  ].join("  ");

  const completo = ouviu !== null && micEstado !== "parado" && rede !== null;

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-5 pb-12 pt-8">
      <Cabecalho
        titulo="Teste da voz"
        subtitulo="Três testes rápidos para descobrir por que a chamada não sai. Faça em cada celular."
        voltarPara="/"
      />

      <Passo numero={1} titulo="O som do celular" icone={<Volume2 size={21} strokeWidth={2.1} aria-hidden />}>
        <p className="text-sm leading-relaxed text-suave">
          Ponha o volume no máximo e toque no botão.
        </p>
        <Botao onClick={() => void tocarApito()}>
          {tocou ? "Tocar de novo" : "Tocar um apito"}
        </Botao>
        {recusado && (
          <Veredito
            ok={false}
            texto="O navegador recusou tocar o som. Feche e abra a página de novo e toque no botão antes de qualquer outra coisa."
          />
        )}
        {tocou && ouviu === null && (
          <div className="flex gap-3">
            <Botao variante="claro" onClick={() => setOuviu("sim")}>
              Ouvi
            </Botao>
            <Botao variante="claro" onClick={() => setOuviu("nao")}>
              Não ouvi
            </Botao>
          </div>
        )}
        {ouviu === "sim" && <Veredito ok texto="O alto-falante funciona." />}
        {ouviu === "nao" && (
          <Veredito
            ok={false}
            texto="Confira três coisas e toque de novo: o volume no máximo, nenhum fone de ouvido conectado e, no iPhone, a chavinha da lateral virada para o lado da tela (sem a tarja laranja à mostra)."
          />
        )}
      </Passo>

      <Passo numero={2} titulo="O microfone" icone={<Mic size={21} strokeWidth={2.1} aria-hidden />}>
        <p className="text-sm leading-relaxed text-suave">
          {autorizacao === "liberado"
            ? "O microfone já está autorizado neste aparelho. Toque no botão e fale alto: a barra precisa se mexer."
            : "Toque no botão, autorize o microfone e fale alto. A barra precisa se mexer."}
        </p>
        <Botao
          onClick={() => void testarMicrofone()}
          disabled={micEstado === "ligado"}
        >
          {micEstado === "ligado" ? "Ouvindo você…" : "Testar o microfone"}
        </Botao>

        {micEstado === "ligado" && (
          <>
            <div
              className="h-5 w-full overflow-hidden rounded-full bg-black/[0.08] ring-1 ring-inset ring-black/[0.06]"
              role="meter"
              aria-label="Volume da sua voz"
              aria-valuenow={nivel}
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-emerald-600 transition-[width] duration-75"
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
            {picoMic > 12 && <DicaDeInstalar />}
          </>
        )}
        {micEstado === "negado" && (
          <>
            <Veredito ok={false} texto={recadoDoMicrofone(motivoMic)} />
            {(motivoMic === "negado" || motivoMic === "falhou") && (
              <ComoAutorizar />
            )}
          </>
        )}
      </Passo>

      <Passo numero={3} titulo="A rede" icone={<Wifi size={21} strokeWidth={2.1} aria-hidden />}>
        <p className="text-sm leading-relaxed text-suave">
          Verifica se este celular consegue abrir caminho para o outro. Demora
          uns 8 segundos.
        </p>
        <Botao onClick={() => void testarAInternet()} disabled={testandoRede}>
          {testandoRede ? "Testando…" : "Testar a rede"}
        </Botao>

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
            {rede.retransmissor > 0 ? (
              <Veredito
                ok
                texto="O retransmissor respondeu: a conversa funciona mesmo com os dois celulares no 4G."
              />
            ) : !turn?.configurado ? (
              <Veredito
                atencao
                texto="Não há servidor de retransmissão configurado. No mesmo Wi-Fi a conversa funciona assim mesmo; é com os dois celulares no 4G que ela pode não conectar."
              />
            ) : turn.motivo === "sem-autorizacao" ? (
              <Veredito
                atencao
                texto="Para testar o retransmissor aqui, entre com a sua conta de funcionário: por segurança ele só responde a quem está logado ou a uma chamada acontecendo."
              />
            ) : (
              <Veredito
                ok={false}
                texto="O retransmissor está configurado mas não respondeu. Avise quem cuida do sistema."
              />
            )}
          </>
        )}
      </Passo>

      <section className="rounded-3xl bg-noite p-5 text-white shadow-cartao ring-1 ring-inset ring-white/10">
        <h2 className="text-lg font-bold tracking-tight">Resultado</h2>
        <p className="mt-2 text-sm leading-relaxed text-white/60">
          {completo
            ? "Mande este código para quem cuida do sistema."
            : "Faça os três testes acima para completar o código."}
        </p>
        <p className="mt-3.5 select-all rounded-2xl bg-white/10 px-4 py-3.5 text-center font-mono text-sm tracking-tight">
          {codigo}
        </p>
      </section>

      <Link
        href="/"
        className="mt-auto text-center text-sm font-medium text-suave underline decoration-dotted underline-offset-4"
      >
        Voltar ao início
      </Link>
    </main>
  );
}
