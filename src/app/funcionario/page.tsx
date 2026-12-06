"use client";

import Link from "next/link";
import { useState } from "react";
import { Cabecalho } from "@/components/Cabecalho";
import { SeloDemonstracao } from "@/components/SeloDemonstracao";

const botaoPrimario =
  "w-full rounded-xl bg-brand px-5 py-4 text-base font-semibold text-white shadow-sm transition active:scale-[0.99] disabled:opacity-40";

export default function Funcionario() {
  const [matricula, setMatricula] = useState("");
  const [liberado, setLiberado] = useState(false);

  if (liberado) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-6 px-5 py-8 text-center">
        <span className="flex h-20 w-20 items-center justify-center rounded-full bg-emerald-600 text-4xl font-bold text-white">
          ✓
        </span>
        <div aria-live="polite">
          <h1 className="text-2xl font-semibold tracking-tight">
            Entrada liberada
          </h1>
          <p className="mt-2 text-base text-foreground/70">
            Matrícula {matricula} registrada. O portão está abrindo.
          </p>
        </div>
        <Link
          href="/"
          className="text-sm font-medium text-foreground/60 underline decoration-dotted"
        >
          Voltar ao início
        </Link>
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

      <div className="flex aspect-square flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-black/15 bg-white px-6 text-center">
        <span className="text-sm font-semibold uppercase tracking-widest text-foreground/40">
          Reconhecimento facial
        </span>
        <p className="text-sm text-foreground/60">
          Depende do equipamento instalado no portão. Ainda não está ligado.
        </p>
      </div>

      <form
        className="flex flex-col gap-4"
        onSubmit={(evento) => {
          evento.preventDefault();
          setLiberado(true);
        }}
      >
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">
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
            className="w-full rounded-xl border border-black/15 bg-white px-4 py-3.5 text-center text-2xl font-semibold tracking-[0.3em] outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20"
          />
        </label>
        <button
          type="submit"
          className={botaoPrimario}
          disabled={matricula.length < 4}
        >
          Liberar entrada
        </button>
      </form>

      <SeloDemonstracao texto="qualquer matrícula com 4 dígitos ou mais libera. Nada é conferido ainda." />

      <p className="text-sm text-foreground/60">
        A matrícula digitada é a alternativa para quando o rosto não é
        reconhecido — chuva, poeira, capacete, máscara ou câmera com defeito.
        Sem ela, uma falha do equipamento deixa o funcionário parado no portão.
      </p>
    </main>
  );
}
