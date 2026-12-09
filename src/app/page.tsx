import Link from "next/link";
import { ChevronRight, ScanFace, UserRound } from "lucide-react";
import { Marca } from "@/components/Marca";
import { GuardarObra } from "@/components/GuardarObra";
import { AtalhoDoPainel } from "@/components/AtalhoDoPainel";

const cartao =
  "group flex items-center gap-4 rounded-3xl p-5 text-left transition duration-150 active:scale-[0.985]";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-9 px-5 pb-10 pt-14">
      {/* Guarda o ?obra= do QR, para o cartaz do portão poder apontar para
          cá e não só para /visitante. Não desenha nada. */}
      <GuardarObra />

      <header className="flex flex-col items-center text-center">
        <Marca tamanho={72} />
        <h1 className="mt-5 text-4xl font-bold tracking-[-0.03em]">
          Portalanza
        </h1>
        <p className="mt-1 text-xs font-bold uppercase tracking-[0.22em] text-suave">
          Portaria da obra
        </p>
        <p className="mt-4 text-[0.975rem] leading-relaxed text-suave text-balance">
          Identifique-se para liberar a entrada.
        </p>
      </header>

      <nav className="flex flex-col gap-3.5" aria-label="Tipo de acesso">
        {/* Só aparece para quem está logado. Visitante no portão não vê
            nada disto. Ver o comentário no alto do componente. */}
        <AtalhoDoPainel />

        <Link
          href="/visitante"
          className={`${cartao} bg-gradient-to-br from-brand to-brand-dark text-white shadow-botao`}
        >
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/15">
            <UserRound size={24} strokeWidth={2.2} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-bold tracking-tight">
              Sou visitante
            </span>
            <span className="mt-0.5 block text-sm leading-snug text-white/75">
              Chamar quem eu preciso falar
            </span>
          </span>
          <ChevronRight
            size={22}
            aria-hidden
            className="shrink-0 text-white/55 transition group-hover:translate-x-0.5"
          />
        </Link>

        <Link
          href="/funcionario"
          className={`${cartao} bg-superficie shadow-cartao ring-1 ring-inset ring-black/[0.06]`}
        >
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-claro text-brand">
            <ScanFace size={24} strokeWidth={2.2} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-bold tracking-tight">
              Sou funcionário
            </span>
            <span className="mt-0.5 block text-sm leading-snug text-suave">
              Entrada por reconhecimento facial
            </span>
          </span>
          <ChevronRight
            size={22}
            aria-hidden
            className="shrink-0 text-foreground/25 transition group-hover:translate-x-0.5"
          />
        </Link>
      </nav>

      <footer className="mt-auto flex flex-col items-center gap-4 pt-6">
        <p className="max-w-xs text-center text-xs leading-relaxed text-suave">
          Em caso de emergência ou falha, procure o telefone fixado no portão.
        </p>
        <div className="flex items-center gap-3 text-xs font-medium text-suave/80">
          <Link href="/teste-de-voz" className="underline decoration-dotted underline-offset-4 hover:text-foreground">
            Testar a voz
          </Link>
          <span aria-hidden className="text-suave/40">
            •
          </span>
          <Link href="/entrar" className="underline decoration-dotted underline-offset-4 hover:text-foreground">
            Painel do funcionário
          </Link>
        </div>
      </footer>
    </main>
  );
}
