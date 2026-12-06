"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Cabecalho } from "@/components/Cabecalho";
import { entrar } from "@/lib/portaria";

const campo =
  "w-full rounded-xl border border-black/15 bg-white px-4 py-3.5 text-base outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20";

export default function Entrar() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    setEnviando(true);
    setErro("");

    const falha = await entrar(email, senha);
    if (falha) {
      setErro("E-mail ou senha incorretos.");
      setEnviando(false);
      return;
    }
    router.push("/painel");
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-7 px-5 py-10">
      <Cabecalho
        titulo="Entrar na sua conta"
        subtitulo="Área de quem recebe as chamadas da portaria."
        voltarPara="/"
      />

      <form className="flex flex-col gap-4" onSubmit={enviar}>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">E-mail</span>
          <input
            className={campo}
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setErro("");
            }}
            autoComplete="username"
            inputMode="email"
            autoCapitalize="none"
            required
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Senha</span>
          <input
            className={campo}
            type="password"
            value={senha}
            onChange={(e) => {
              setSenha(e.target.value);
              setErro("");
            }}
            autoComplete="current-password"
            required
          />
        </label>

        {erro && (
          <p role="alert" className="text-sm font-medium text-red-700">
            {erro}
          </p>
        )}

        <button
          type="submit"
          disabled={enviando}
          className="w-full rounded-xl bg-brand px-5 py-4 text-base font-semibold text-white shadow-sm transition active:scale-[0.99] disabled:opacity-50"
        >
          {enviando ? "Entrando…" : "Entrar"}
        </button>
      </form>

      <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <span className="font-semibold">Contas de teste:</span> as cinco contas
        da obra usam a senha inicial{" "}
        <code className="font-mono">PortariaObra2026</code>. Troque antes de
        usar na obra de verdade — hoje qualquer pessoa com o endereço do site
        consegue entrar com ela.
      </p>
    </main>
  );
}
