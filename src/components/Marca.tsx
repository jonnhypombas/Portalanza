/**
 * A marca do Portalanza: uma cancela de portaria levantada.
 *
 * O desenho é SVG puro, sem arquivo de imagem, para abrir instantâneo no
 * 4G da obra e ficar nítido em qualquer tamanho de tela.
 */

export function Simbolo({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden className={className} fill="none">
      {/* chão */}
      <rect
        x="5"
        y="38"
        width="38"
        height="3.4"
        rx="1.7"
        fill="currentColor"
        opacity="0.4"
      />
      {/* poste, que fica à mostra abaixo da cancela */}
      <rect
        x="8.5"
        y="14"
        width="7"
        height="24"
        rx="2.4"
        fill="currentColor"
      />
      {/* cancela levantada, com as faixas de sinalização */}
      <g transform="rotate(-40 12 17.5)">
        <rect
          x="8.5"
          y="13.9"
          width="33"
          height="7.2"
          rx="3.6"
          fill="currentColor"
        />
        <rect x="20" y="13.9" width="4.4" height="7.2" fill="#f59e0b" />
        <rect x="30" y="13.9" width="4.4" height="7.2" fill="#f59e0b" />
      </g>
    </svg>
  );
}

/** O símbolo dentro da plaquinha azul, do jeito que aparece nas telas. */
export function Marca({
  tamanho = 48,
  className = "",
}: {
  tamanho?: number;
  className?: string;
}) {
  return (
    <span
      style={{ width: tamanho, height: tamanho }}
      className={`grid shrink-0 place-items-center rounded-[28%] bg-gradient-to-br from-brand to-brand-dark text-white shadow-botao ${className}`}
    >
      <Simbolo className="h-[72%] w-[72%]" />
    </span>
  );
}
