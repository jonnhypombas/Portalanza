"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { buscarSetor } from "@/lib/setores";
import {
  assinarVisitas,
  autorizarEntrada,
  funcionarioAtual,
  horaCurta,
  liberarSaida,
  listarVisitas,
  recusarEntrada,
  sair,
  type Funcionario,
  type Visita,
} from "@/lib/portaria";

const botaoVerde =
  "w-full rounded-xl bg-emerald-600 px-4 py-3.5 text-base font-semibold text-white shadow-sm transition active:scale-[0.99] disabled:opacity-50";
const botaoNeutro =
  "w-full rounded-xl border border-black/15 bg-white px-4 py-3.5 text-base font-semibold text-foreground/70 transition active:scale-[0.99] disabled:opacity-50";
const botaoVermelho =
  "w-full rounded-xl border border-red-300 bg-white px-4 py-3.5 text-base font-semibold text-red-700 transition active:scale-[0.99] disabled:opacity-50";

function nomeSetor(id: string) {
  return buscarSetor(id)?.nome ?? id;
}

export default function Painel() {
  const router = useRouter();
  const [funcionario, setFuncionario] = useState<Funcionario | null>(null);
  const [visitas, setVisitas] = useState<Visita[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const recarregar = useCallback(async () => {
    setVisitas(await listarVisitas());
  }, []);

  useEffect(() => {
    let ativo = true;

    (async () => {
      const atual = await funcionarioAtual();
      if (!ativo) return;
      if (!atual) {
        router.replace("/entrar");
        return;
      }
      setFuncionario(atual);
      await recarregar();
      if (ativo) setCarregando(false);
    })();

    return () => {
      ativo = false;
    };
  }, [router, recarregar]);

  // Atualiza sozinho quando o banco muda, com uma recarga a cada 10s como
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

  async function agir(
    id: string,
    acao: (id: string, funcionarioId: string) => Promise<string | null>,
  ) {
    if (!funcionario) return;
    setOcupado(id);
    await acao(id, funcionario.id);
    await recarregar();
    setOcupado(null);
  }

  if (carregando || !funcionario) {
    return (
      <main className="flex flex-1 items-center justify-center px-5">
        <p className="text-base text-foreground/60">Carregando…</p>
      </main>
    );
  }

  const chamandoVoce = visitas.filter(
    (v) => v.status === "chamando" && v.setor_id === funcionario.setor_id,
  );
  const outrasChamadas = visitas.filter(
    (v) => v.status === "chamando" && v.setor_id !== funcionario.setor_id,
  );
  const dentro = visitas.filter((v) => v.status === "dentro");
  const liberadosPorVoce = visitas.filter(
    (v) => v.autorizada_por === funcionario.id,
  );

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-7 px-5 py-8">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {funcionario.nome}
          </h1>
          <p className="text-sm text-foreground/60">
            {nomeSetor(funcionario.setor_id)}
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            await sair();
            router.replace("/entrar");
          }}
          className="rounded-lg px-2 py-1 text-sm font-medium text-foreground/55 underline decoration-dotted"
        >
          Sair
        </button>
      </header>

      <section className="rounded-2xl border border-black/10 bg-white px-5 py-5 shadow-sm">
        <p className="text-sm font-medium text-foreground/60">
          Pessoas dentro da obra agora
        </p>
        <p className="mt-1 text-5xl font-semibold tabular-nums">
          {dentro.length}
        </p>
        <p className="mt-2 text-sm text-foreground/55">
          Só saem da conta quando alguém liberar a saída.
        </p>
      </section>

      {chamandoVoce.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold uppercase tracking-widest text-brand">
            Chamando você ({chamandoVoce.length})
          </h2>
          {chamandoVoce.map((visita) => (
            <article
              key={visita.id}
              className="flex flex-col gap-4 rounded-2xl border-2 border-brand bg-white p-5 shadow-sm"
            >
              <div>
                <p className="text-lg font-semibold">{visita.nome}</p>
                {visita.empresa && (
                  <p className="text-base text-foreground/70">
                    {visita.empresa}
                  </p>
                )}
                <p className="mt-3 border-t border-black/10 pt-3 text-base">
                  {visita.motivo}
                </p>
                <p className="mt-1 text-sm text-foreground/55">
                  Chegou às {horaCurta(visita.criada_em)}
                </p>
              </div>

              <div className="flex flex-col gap-2">
                <a
                  href={`tel:${visita.telefone.replace(/[^\d+]/g, "")}`}
                  className={`${botaoNeutro} block text-center`}
                >
                  Ligar para {visita.telefone}
                </a>
                <button
                  type="button"
                  disabled={ocupado === visita.id}
                  onClick={() => void agir(visita.id, autorizarEntrada)}
                  className={botaoVerde}
                >
                  Autorizar entrada
                </button>
                <button
                  type="button"
                  disabled={ocupado === visita.id}
                  onClick={() => void agir(visita.id, recusarEntrada)}
                  className={botaoVermelho}
                >
                  Recusar
                </button>
              </div>
            </article>
          ))}
        </section>
      )}

      {chamandoVoce.length === 0 && (
        <p className="rounded-2xl border border-dashed border-black/15 px-5 py-6 text-center text-base text-foreground/55">
          Nenhuma chamada para você no momento.
        </p>
      )}

      {outrasChamadas.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-widest text-foreground/45">
            Chamando outros setores ({outrasChamadas.length})
          </h2>
          <ul className="flex flex-col gap-2">
            {outrasChamadas.map((visita) => (
              <li
                key={visita.id}
                className="rounded-xl border border-black/10 bg-white px-4 py-3 text-sm"
              >
                <span className="font-medium">{visita.nome}</span>
                <span className="text-foreground/55">
                  {" "}
                  · {nomeSetor(visita.setor_id)} ·{" "}
                  {horaCurta(visita.criada_em)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-widest text-foreground/45">
          Dentro da obra ({dentro.length})
        </h2>
        {dentro.length === 0 ? (
          <p className="rounded-xl border border-dashed border-black/15 px-4 py-5 text-center text-sm text-foreground/50">
            Ninguém dentro da obra agora.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {dentro.map((visita) => (
              <li
                key={visita.id}
                className="flex flex-col gap-3 rounded-2xl border border-black/10 bg-white p-4 shadow-sm"
              >
                <div>
                  <p className="text-base font-semibold">{visita.nome}</p>
                  <p className="text-sm text-foreground/60">
                    {visita.empresa ?? "Sem empresa"} ·{" "}
                    {nomeSetor(visita.setor_id)}
                  </p>
                  <p className="mt-1 text-sm text-foreground/55">
                    Entrou às {horaCurta(visita.autorizada_em)}
                    {visita.autorizada_por === funcionario.id &&
                      " · liberado por você"}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={ocupado === visita.id}
                  onClick={() => void agir(visita.id, liberarSaida)}
                  className={botaoNeutro}
                >
                  Liberar saída
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold uppercase tracking-widest text-foreground/45">
          Liberados por você ({liberadosPorVoce.length})
        </h2>
        {liberadosPorVoce.length === 0 ? (
          <p className="rounded-xl border border-dashed border-black/15 px-4 py-5 text-center text-sm text-foreground/50">
            Você ainda não liberou ninguém.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {liberadosPorVoce.map((visita) => (
              <li
                key={visita.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-black/10 bg-white px-4 py-3"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">
                    {visita.nome}
                  </span>
                  <span className="block truncate text-xs text-foreground/55">
                    {visita.empresa ?? "Sem empresa"} ·{" "}
                    {horaCurta(visita.autorizada_em)}
                  </span>
                </span>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                    visita.status === "dentro"
                      ? "bg-emerald-100 text-emerald-800"
                      : visita.status === "saiu"
                        ? "bg-black/5 text-foreground/60"
                        : "bg-red-100 text-red-800"
                  }`}
                >
                  {visita.status === "dentro"
                    ? "dentro"
                    : visita.status === "saiu"
                      ? `saiu ${horaCurta(visita.saida_em)}`
                      : "recusado"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
