/**
 * Toque de chamada do painel: som e vibração, no padrão do telefone
 * brasileiro (1 segundo tocando, 2 de silêncio).
 *
 * O som é gerado na hora pelo próprio navegador, sem arquivo de áudio,
 * para tocar instantaneamente e não depender de download na obra.
 */

type Toque = { parar: () => void };

export function tocar(): Toque {
  const ContextoAudio =
    typeof window === "undefined"
      ? undefined
      : (window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext);

  let contexto: AudioContext | null = null;
  let intervalo = 0;
  let parado = false;

  if (ContextoAudio) {
    contexto = new ContextoAudio();
    void contexto.resume();

    const umToque = () => {
      if (!contexto || parado) return;
      const agora = contexto.currentTime;
      const volume = contexto.createGain();
      volume.connect(contexto.destination);
      volume.gain.setValueAtTime(0, agora);
      volume.gain.linearRampToValueAtTime(0.22, agora + 0.04);
      volume.gain.setValueAtTime(0.22, agora + 0.95);
      volume.gain.linearRampToValueAtTime(0, agora + 1);

      for (const frequencia of [440, 480]) {
        const oscilador = contexto.createOscillator();
        oscilador.type = "sine";
        oscilador.frequency.value = frequencia;
        oscilador.connect(volume);
        oscilador.start(agora);
        oscilador.stop(agora + 1);
      }
    };

    umToque();
    intervalo = window.setInterval(umToque, 3000);
  }

  const vibrar = () => navigator.vibrate?.([600, 200, 600, 1600]);
  vibrar();
  const intervaloVibra = window.setInterval(vibrar, 3000);

  return {
    parar: () => {
      parado = true;
      window.clearInterval(intervalo);
      window.clearInterval(intervaloVibra);
      navigator.vibrate?.(0);
      void contexto?.close();
    },
  };
}
