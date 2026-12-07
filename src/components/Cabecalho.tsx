import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

type Props = {
  titulo: string;
  subtitulo?: ReactNode;
  voltarPara?: ComponentProps<typeof Link>["href"];
  onVoltar?: () => void;
};

const voltar =
  "-ml-2 inline-flex w-fit items-center gap-1 rounded-xl py-1.5 pl-1.5 pr-3 text-sm font-semibold text-suave transition hover:bg-black/[0.04] hover:text-foreground";

export function Cabecalho({ titulo, subtitulo, voltarPara, onVoltar }: Props) {
  return (
    <header className="flex flex-col gap-3">
      {onVoltar ? (
        <button type="button" onClick={onVoltar} className={voltar}>
          <ChevronLeft size={18} strokeWidth={2.5} aria-hidden />
          Voltar
        </button>
      ) : (
        voltarPara && (
          <Link href={voltarPara} className={voltar}>
            <ChevronLeft size={18} strokeWidth={2.5} aria-hidden />
            Voltar
          </Link>
        )
      )}
      <div>
        <h1 className="text-[1.75rem] font-bold leading-tight tracking-[-0.02em] text-balance">
          {titulo}
        </h1>
        {subtitulo && (
          <p className="mt-2 text-[0.975rem] leading-relaxed text-suave text-balance">
            {subtitulo}
          </p>
        )}
      </div>
    </header>
  );
}
