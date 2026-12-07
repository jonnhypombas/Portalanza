/**
 * Peças visuais usadas em todas as telas.
 *
 * Existe para que botão, cartão, campo e aviso tenham a mesma cara em todo
 * lugar: antes cada página repetia a sua própria lista de classes, e elas
 * foram ficando diferentes entre si. Mexeu aqui, mudou no site inteiro.
 *
 * Regra das medidas: alvo de toque nunca abaixo de 48px de altura, porque
 * quem usa está de luva, no sol, segurando o celular com uma mão só.
 */

import type { ComponentProps, ReactNode } from "react";

// ------------------------------------------------------------------ botões

type Variante = "primario" | "claro" | "perigo" | "fantasma";

const variantes: Record<Variante, string> = {
  primario:
    "bg-gradient-to-b from-brand to-brand-dark text-white shadow-botao hover:brightness-110",
  claro:
    "bg-superficie text-foreground/80 ring-1 ring-inset ring-black/10 shadow-cartao hover:bg-black/[0.02]",
  perigo:
    "bg-superficie text-red-700 ring-1 ring-inset ring-red-600/25 shadow-cartao hover:bg-red-50",
  fantasma: "text-suave hover:text-foreground",
};

const baseBotao =
  "inline-flex min-h-13 w-full items-center justify-center gap-2.5 rounded-2xl px-5 py-3.5 text-base font-semibold transition duration-150 active:scale-[0.985] disabled:pointer-events-none disabled:opacity-45";

export function estiloBotao(variante: Variante = "primario") {
  return `${baseBotao} ${variantes[variante]}`;
}

export function Botao({
  variante = "primario",
  className = "",
  ...resto
}: { variante?: Variante } & ComponentProps<"button">) {
  return (
    <button
      {...resto}
      className={`${estiloBotao(variante)} ${className}`}
    />
  );
}

// ------------------------------------------------------------------ cartões

/** As classes do cartão, para quando a tag precisa ser section, li etc. */
export const estiloCartao =
  "rounded-3xl bg-superficie p-5 shadow-cartao ring-1 ring-inset ring-black/[0.06]";

export function Cartao({ className = "", ...resto }: ComponentProps<"div">) {
  return <div {...resto} className={`${estiloCartao} ${className}`} />;
}

/** Caixa tracejada de "não há nada aqui". */
export function Vazio({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-3xl border border-dashed border-black/15 px-5 py-7 text-center text-sm leading-relaxed text-suave">
      {children}
    </p>
  );
}

export function TituloSecao({
  children,
  contagem,
}: {
  children: ReactNode;
  contagem?: number;
}) {
  return (
    <h2 className="flex items-center gap-2 px-1 text-[0.7rem] font-bold uppercase tracking-[0.14em] text-suave">
      {children}
      {contagem !== undefined && (
        <span className="rounded-full bg-black/[0.07] px-2 py-0.5 text-xs font-bold tabular-nums tracking-normal text-foreground/65">
          {contagem}
        </span>
      )}
    </h2>
  );
}

// ------------------------------------------------------------------- avisos

type Tom = "info" | "alerta" | "erro" | "ok";

const tons: Record<Tom, string> = {
  info: "bg-brand-claro text-brand-dark ring-brand/15",
  alerta: "bg-amber-50 text-amber-900 ring-amber-500/25",
  erro: "bg-red-50 text-red-800 ring-red-600/20",
  ok: "bg-emerald-50 text-emerald-900 ring-emerald-600/20",
};

export function Aviso({
  tom = "info",
  titulo,
  children,
  ...resto
}: { tom?: Tom; titulo?: string; children: ReactNode } & ComponentProps<"div">) {
  return (
    <div
      {...resto}
      className={`rounded-2xl px-4 py-3.5 text-sm leading-relaxed ring-1 ring-inset ${tons[tom]}`}
    >
      {titulo && <strong className="font-semibold">{titulo} </strong>}
      {children}
    </div>
  );
}

// ----------------------------------------------------------------- desfecho

const halos: Record<Tom, string> = {
  info: "bg-brand text-white shadow-[0_0_0_12px_var(--color-brand-claro)]",
  alerta: "bg-amber-500 text-white shadow-[0_0_0_12px_var(--color-amber-100)]",
  erro: "bg-red-600 text-white shadow-[0_0_0_12px_var(--color-red-100)]",
  ok: "bg-emerald-600 text-white shadow-[0_0_0_12px_var(--color-emerald-100)]",
};

/** Tela de fim de fluxo: entrada liberada, recusada, ninguém atendeu. */
export function Desfecho({
  tom,
  icone,
  titulo,
  children,
  acoes,
}: {
  tom: Tom;
  icone: ReactNode;
  titulo: string;
  children?: ReactNode;
  acoes?: ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-7 py-8 text-center">
      <span
        className={`grid h-20 w-20 place-items-center rounded-full ${halos[tom]}`}
      >
        {icone}
      </span>
      <div aria-live="polite" className="flex flex-col gap-2.5">
        <h1 className="text-[1.75rem] font-bold leading-tight tracking-[-0.02em] text-balance">
          {titulo}
        </h1>
        {children}
      </div>
      {acoes && <div className="flex w-full flex-col gap-2.5">{acoes}</div>}
    </div>
  );
}

// ------------------------------------------------------------------- campos

const baseCampo =
  "w-full rounded-2xl bg-superficie px-4 py-3.5 text-base text-foreground ring-1 ring-inset ring-black/[0.18] outline-none transition placeholder:text-suave/55 focus:ring-2 focus:ring-brand";

export function Campo({
  rotulo,
  dica,
  className = "",
  ...resto
}: { rotulo: ReactNode; dica?: string } & ComponentProps<"input">) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="px-1 text-sm font-semibold text-foreground/80">
        {rotulo}
      </span>
      <input {...resto} className={`${baseCampo} ${className}`} />
      {dica && <span className="px-1 text-xs text-suave">{dica}</span>}
    </label>
  );
}

export function AreaTexto({
  rotulo,
  className = "",
  ...resto
}: { rotulo: ReactNode } & ComponentProps<"textarea">) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="px-1 text-sm font-semibold text-foreground/80">
        {rotulo}
      </span>
      <textarea
        {...resto}
        className={`${baseCampo} min-h-26 resize-none ${className}`}
      />
    </label>
  );
}

// ------------------------------------------------------------------ pessoas

export function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/);
  const primeira = partes[0]?.[0] ?? "?";
  const ultima = partes.length > 1 ? partes[partes.length - 1][0] : "";
  return (primeira + ultima).toUpperCase();
}

export function Avatar({
  nome,
  className = "",
}: {
  nome: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-claro text-sm font-bold text-brand ${className}`}
    >
      {iniciais(nome)}
    </span>
  );
}

export function Etiqueta({
  tom = "info",
  children,
}: {
  tom?: Tom | "neutro";
  children: ReactNode;
}) {
  const cores: Record<Tom | "neutro", string> = {
    info: "bg-brand-claro text-brand-dark",
    alerta: "bg-amber-100 text-amber-900",
    erro: "bg-red-100 text-red-800",
    ok: "bg-emerald-100 text-emerald-900",
    neutro: "bg-black/[0.06] text-suave",
  };
  return (
    <span
      className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${cores[tom]}`}
    >
      {children}
    </span>
  );
}
