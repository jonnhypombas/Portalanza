"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Marca } from "@/components/Marca";
import { Aviso, Botao, Campo } from "@/components/ui";
import { entrar, temSessao } from "@/lib/portaria";

export default function Entrar() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  // Começa ligado: ninguém deve ver o formulário antes de se saber se
  // precisa dele. Ver o efeito abaixo.
  const [conferindo, setConferindo] = useState(true);

  /*
   * Quem já está logado não digita senha de novo.
   *
   * ISTO ERA O "ELE SAI DA CONTA QUANDO EU FECHO O APLICATIVO". Não saía: o
   * aplicativo instalado na tela inicial abre sempre em `/`, dali o caminho
   * para o painel passava por aqui, e esta tela mostrava o formulário sem
   * nem olhar se havia sessão guardada. Quem abria via "Entrar na sua
   * conta" e concluía, com toda a razão, que tinha sido desconectado — com
   * a sessão intacta no celular, a dois toques de distância.
   *
   * `temSessao` lê o que está guardado no navegador e não consulta a
   * internet: funciona no subsolo da obra, onde não há sinal.
   */
  useEffect(() => {
    let ativo = true;
    void (async () => {
      const logado = await temSessao();
      if (!ativo) return;
      if (logado) {
        router.replace("/painel");
        return;
      }
      setConferindo(false);
    })();
    return () => {
      ativo = false;
    };
  }, [router]);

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

  if (conferindo) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center gap-5 px-5">
        <Marca tamanho={56} className="animate-pulse" />
        <p className="text-sm font-medium text-suave">Abrindo…</p>
      </main>
    );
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
