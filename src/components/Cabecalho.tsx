import Link from "next/link";
import type { ComponentProps } from "react";

type Props = {
  titulo: string;
  subtitulo?: string;
  voltarPara?: ComponentProps<typeof Link>["href"];
  onVoltar?: () => void;
};

export function Cabecalho({ titulo, subtitulo, voltarPara, onVoltar }: Props) {
  return (
    <header className="flex flex-col gap-3">
      {(voltarPara || onVoltar) &&
        (onVoltar ? (
          <button
            type="button"
            onClick={onVoltar}
            className="-ml-1 w-fit rounded-lg px-1 py-1 text-sm font-medium text-foreground/60 transition hover:text-foreground"
          >
            ← Voltar
          </button>
        ) : (
          <Link
            href={voltarPara!}
            className="-ml-1 w-fit rounded-lg px-1 py-1 text-sm font-medium text-foreground/60 transition hover:text-foreground"
          >
            ← Voltar
          </Link>
        ))}
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{titulo}</h1>
        {subtitulo && (
          <p className="mt-1.5 text-base text-foreground/70">{subtitulo}</p>
        )}
      </div>
    </header>
  );
}
