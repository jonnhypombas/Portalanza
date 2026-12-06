/**
 * Sons de chamada, gerados na hora pelo navegador, sem arquivo de áudio:
 * tocam instantaneamente e não dependem de download na obra.
 *
 * - `tocar`: o toque de quem RECEBE a chamada. Alto, dois tons, com vibração.
 * - `tocarChamando`: o "tuut… tuut" de quem ESTÁ CHAMANDO, mais baixo e
 *   espaçado, no padrão brasileiro de 425 Hz.
 */

export type Toque = { parar: () => void };

type Padrao = {
  frequencias: number[];
  volume: number;
  duracao: number;
  intervalo: number;
  vibrar: boolean;
};

const RECEBENDO: Padrao = {
  frequencias: [440, 480],
  volume: 0.22,
  duracao: 1,
  intervalo: 3000,
  vibrar: true,
};

const CHAMANDO: Padrao = {
  frequencias: [425],
  volume: 0.12,
  duracao: 1,
  intervalo: 4000,
  vibrar: false,
};

function iniciar(padrao: Padrao): Toque {
  const ContextoAudio =
    typeof window === "undefined"
      ? undefined
      : (window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext);

  let contexto: AudioContext | null = null;
  let intervaloSom = 0;
  let intervaloVibra = 0;
  let parado = false;

  if (ContextoAudio) {
    contexto = new ContextoAudio();
    void contexto.resume();

    const umToque = () => {
      if (!contexto || parado) return;
      const agora = contexto.currentTime;
      const fim = agora + padrao.duracao;

      const volume = contexto.createGain();
      volume.connect(contexto.destination);
      volume.gain.setValueAtTime(0, agora);
      volume.gain.linearRampToValueAtTime(padrao.volume, agora + 0.04);
      volume.gain.setValueAtTime(padrao.volume, fim - 0.05);
      volume.gain.linearRampToValueAtTime(0, fim);

      for (const frequencia of padrao.frequencias) {
        const oscilador = contexto.createOscillator();
        oscilador.type = "sine";
        oscilador.frequency.value = frequencia;
        oscilador.connect(volume);
        oscilador.start(agora);
        oscilador.stop(fim);
      }
    };

    umToque();
    intervaloSom = window.setInterval(umToque, padrao.intervalo);
  }

  if (padrao.vibrar) {
    const vibrar = () => navigator.vibrate?.([600, 200, 600, 1600]);
    vibrar();
    intervaloVibra = window.setInterval(vibrar, padrao.intervalo);
  }

  return {
    parar: () => {
      parado = true;
      window.clearInterval(intervaloSom);
      window.clearInterval(intervaloVibra);
      if (padrao.vibrar) navigator.vibrate?.(0);
      void contexto?.close();
    },
  };
}

/** Toque de quem recebe a chamada. */
export function tocar(): Toque {
  return iniciar(RECEBENDO);
}

/** Toque de quem está chamando, ouvido pelo visitante no portão. */
export function tocarChamando(): Toque {
  return iniciar(CHAMANDO);
}
