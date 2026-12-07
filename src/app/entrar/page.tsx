"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Marca } from "@/components/Marca";
import { Aviso, Botao, Campo } from "@/components/ui";
import { entrar } from "@/lib/portaria";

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
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-8 px-5 py-12">
      <header className="flex flex-col items-center text-center">
        <Marca tamanho={60} />
        <h1 className="mt-5 text-[1.75rem] font-bold tracking-[-0.02em]">
          Entrar na sua conta
        </h1>
        <p className="mt-2 text-[0.975rem] leading-relaxed text-suave text-balance">
          Área de quem recebe as chamadas da portaria.
        </p>
      </header>

      <form className="flex flex-col gap-4" onSubmit={enviar}>
        <Campo
          rotulo="E-mail"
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

        <Campo
          rotulo="Senha"
          type="password"
          value={senha}
          onChange={(e) => {
            setSenha(e.target.value);
            setErro("");
          }}
          autoComplete="current-password"
          required
        />

        {erro && (
          <Aviso tom="erro" role="alert">
            {erro}
          </Aviso>
        )}

        <Botao type="submit" disabled={enviando} className="mt-1">
          {enviando ? "Entrando…" : "Entrar"}
        </Botao>
      </form>

      <Aviso tom="alerta" titulo="Contas de teste:">
        as cinco contas da obra usam a senha inicial{" "}
        <code className="rounded bg-amber-900/10 px-1 py-0.5 font-mono text-[0.8em]">
          PortariaObra2026
        </code>
        . Troque antes de usar na obra de verdade — hoje qualquer pessoa com o
        endereço do site consegue entrar com ela.
      </Aviso>

      <Link
        href="/"
        className="text-center text-sm font-medium text-suave underline decoration-dotted underline-offset-4"
      >
        Voltar ao início
      </Link>
    </main>
  );
}
