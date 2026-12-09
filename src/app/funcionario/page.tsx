"use client";

import Link from "next/link";
import { useState } from "react";
import { CheckCheck, ScanFace } from "lucide-react";
import { Cabecalho } from "@/components/Cabecalho";
import { SeloDemonstracao } from "@/components/SeloDemonstracao";
import { Aviso, Botao, Desfecho } from "@/components/ui";
import { MODO_DEMONSTRACAO } from "@/lib/demonstracao";

export default function Funcionario() {
  const [matricula, setMatricula] = useState("");
  const [liberado, setLiberado] = useState(false);

  if (liberado) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 py-8">
        <Desfecho
          tom="ok"
          icone={<CheckCheck size={38} strokeWidth={2.4} aria-hidden />}
          titulo="Entrada liberada"
          acoes={
            <Link
              href="/"
              className="text-center text-sm font-medium text-suave underline decoration-dotted underline-offset-4"
            >
              Voltar ao início
            </Link>
          }
        >
          <p className="text-[0.975rem] leading-relaxed text-suave text-balance">
            Matrícula {matricula} registrada. O portão está abrindo.
          </p>
        </Desfecho>
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-7 px-5 py-8">
      <Cabecalho
        titulo="Entrada de funcionário"
        subtitulo="Posicione o rosto no totem do portão."
        voltarPara="/"
      />

      <div className="relative flex aspect-square flex-col items-center justify-center gap-4 overflow-hidden rounded-[2rem] bg-superficie px-8 text-center shadow-cartao ring-1 ring-inset ring-black/[0.06]">
        {/* cantos de mira, como o visor de uma câmera */}
        {[
          "left-6 top-6 rounded-tl-2xl border-l-[3px] border-t-[3px]",
          "right-6 top-6 rounded-tr-2xl border-r-[3px] border-t-[3px]",
          "bottom-6 left-6 rounded-bl-2xl border-b-[3px] border-l-[3px]",
          "bottom-6 right-6 rounded-br-2xl border-b-[3px] border-r-[3px]",
        ].map((canto) => (
          <span
            key={canto}
            aria-hidden
            className={`pointer-events-none absolute h-10 w-10 border-brand/20 ${canto}`}
          />
        ))}
        <ScanFace
          size={56}
          strokeWidth={1.6}
          aria-hidden
          className="text-brand/35"
        />
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-suave">
            Reconhecimento facial
          </p>
          <p className="mt-2 text-sm leading-relaxed text-suave">
            Depende do equipamento instalado no portão. Ainda não está ligado.
          </p>
        </div>
      </div>

      {/*
        O FORMULÁRIO DE MATRÍCULA SÓ EXISTE EM DEMONSTRAÇÃO.
        Ele não confere nada: aceita qualquer número de 4 dígitos e mostra
        "Entrada liberada". Serve para dar de ver o desenho da tela enquanto
        o equipamento do portão não existe. No endereço de verdade seria uma
        tela ensinando a obra a confiar numa liberação que não aconteceu —
        e que não deixa registro de passagem nenhum, então nem dá para
        descobrir depois quem entrou. Ver src/lib/demonstracao.ts.
      */}
      {MODO_DEMONSTRACAO ? (
        <>
          <form
            className="flex flex-col gap-4"
            onSubmit={(evento) => {
              evento.preventDefault();
              setLiberado(true);
            }}
          >
            <label className="flex flex-col gap-1.5">
              <span className="px-1 text-sm font-semibold text-foreground/80">
                Não reconheceu? Digite sua matrícula
              </span>
              <input
                value={matricula}
                onChange={(e) =>
                  setMatricula(e.target.value.replace(/\D/g, "").slice(0, 8))
                }
                inputMode="numeric"
                autoComplete="off"
                placeholder="00000"
                required
                minLength={4}
                className="w-full rounded-2xl bg-superficie px-4 py-4 text-center text-2xl font-bold tracking-[0.3em] text-foreground ring-1 ring-inset ring-black/[0.18] outline-none transition placeholder:text-suave/40 focus:ring-2 focus:ring-brand"
              />
            </label>
            <Botao type="submit" disabled={matricula.length < 4}>
              Liberar entrada
            </Botao>
          </form>

          <SeloDemonstracao texto="qualquer matrícula com 4 dígitos ou mais libera. Nada é conferido ainda." />

          <p className="px-1 text-sm leading-relaxed text-suave">
            A matrícula digitada é a alternativa para quando o rosto não é
            reconhecido — chuva, poeira, capacete, máscara ou câmera com
            defeito. Sem ela, uma falha do equipamento deixa o funcionário
            parado no portão.
          </p>
        </>
      ) : (
        <>
          <Aviso tom="info">
            A entrada de funcionário é pelo totem do portão. Esta tela não
            libera ninguém.
          </Aviso>

          <p className="px-1 text-sm leading-relaxed text-suave">
            Se o rosto não for reconhecido — chuva, poeira, capacete, máscara
            ou câmera com defeito —, procure a portaria. A liberação pela
            matrícula vai existir aqui quando estiver ligada ao equipamento e
            deixando registro de passagem; até lá, não há como liberar por
            esta tela.
          </p>
        </>
      )}
    </main>
  );
}
