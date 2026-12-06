import Link from "next/link";

const cartao =
  "flex items-center justify-between gap-4 rounded-2xl border px-5 py-6 text-left shadow-sm transition active:scale-[0.99]";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-10 px-5 py-12">
      <header className="text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-foreground/50">
          Portaria da obra
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">
          Portalanza
        </h1>
        <p className="mt-3 text-base text-foreground/70">
          Identifique-se para liberar a entrada.
        </p>
      </header>

      <nav className="flex flex-col gap-4" aria-label="Tipo de acesso">
        <Link
          href="/funcionario"
          className={`${cartao} border-black/10 bg-white`}
        >
          <span>
            <span className="block text-lg font-semibold">Sou funcionário</span>
            <span className="mt-0.5 block text-sm text-foreground/60">
              Entrada por reconhecimento facial
            </span>
          </span>
          <span aria-hidden className="text-2xl text-foreground/30">
            →
          </span>
        </Link>

        <Link
          href="/visitante"
          className={`${cartao} border-brand bg-brand text-white`}
        >
          <span>
            <span className="block text-lg font-semibold">Sou visitante</span>
            <span className="mt-0.5 block text-sm text-white/75">
              Chamar quem eu preciso falar
            </span>
          </span>
          <span aria-hidden className="text-2xl text-white/60">
            →
          </span>
        </Link>
      </nav>

      <footer className="mt-auto flex flex-col gap-3 text-center">
        <p className="text-xs text-foreground/50">
          Em caso de emergência ou falha, procure o telefone fixado no portão.
        </p>
        <Link
          href="/teste-de-voz"
          className="text-xs font-medium text-foreground/40 underline decoration-dotted"
        >
          A voz não funcionou? Teste este celular
        </Link>
        <Link
          href="/entrar"
          className="text-xs font-medium text-foreground/40 underline decoration-dotted"
        >
          Painel do funcionário (uso interno)
        </Link>
      </footer>
    </main>
  );
}
