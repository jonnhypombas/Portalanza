/**
 * Os dois toques da chamada, montados sobre src/lib/som.ts.
 *
 * - `tocar`: o toque de quem RECEBE. Dois tons, alto, com vibração.
 * - `tocarChamando`: o "tuut… tuut" de quem ESTÁ CHAMANDO, mais baixo e
 *   espaçado, no padrão brasileiro de 425 Hz.
 *
 * Os dois saem por um <audio>, e não pela Web Audio, porque o silencioso
 * do iPhone cala a Web Audio. Está explicado em som.ts.
 */

import { tocarEmLoop, type Toque } from "./som";

export type { Toque };

/** Toque de quem recebe a chamada. */
export function tocar(): Toque {
  return tocarEmLoop({
    frequencias: [440, 480],
    duracao: 1,
    pausa: 2,
    volume: 0.5,
    vibrar: true,
  });
}

/** Toque de quem está chamando, ouvido pelo visitante no portão. */
export function tocarChamando(): Toque {
  return tocarEmLoop({
    frequencias: [425],
    duracao: 1,
    pausa: 3,
    volume: 0.3,
    vibrar: false,
  });
}
