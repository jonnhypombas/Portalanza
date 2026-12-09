import { MODO_DEMONSTRACAO } from "@/lib/demonstracao";
import { Aviso } from "./ui";

/**
 * O aviso amarelo de "isto é só demonstração".
 *
 * Não desenha nada quando o modo demonstração está desligado. É rede de
 * segurança de propósito: quem usar este selo numa tela nova não precisa
 * lembrar de desligá-lo na publicação de verdade. Mas o selo sozinho não
 * basta — a tela que finge tem de desaparecer também, e não só o aviso de
 * que ela finge.
 */
export function SeloDemonstracao({ texto }: { texto: string }) {
  if (!MODO_DEMONSTRACAO) return null;
  return (
    <Aviso tom="alerta" titulo="Modo demonstração:">
      {texto}
    </Aviso>
  );
}
