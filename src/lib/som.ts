/**
 * Como o Portalanza faz barulho no celular.
 *
 * O jeito óbvio — gerar o tom com a Web Audio API — não serve: no iPhone a
 * chavinha do silencioso corta tudo que sai pela Web Audio, e ninguém na
 * obra lembra de tirar o celular do silencioso. Um toque de portaria que
 * só funciona com o celular fora do silencioso não é um toque.
 *
 * O que funciona é tocar um <audio> comum, que o iPhone trata como mídia e
 * deixa passar mesmo no silencioso. Então em vez de oscilador, este arquivo
 * monta um arquivo WAV na memória, na hora, e entrega para um <audio>.
 * Nada é baixado: o som nasce aqui dentro.
 *
 * Em cima disso, o Safari 17 trouxe `navigator.audioSession`. Declarar a
 * sessão como "playback" reforça que isto é som para ser ouvido. Onde não
 * existe, o <audio> já resolve sozinho.
 */

export type Toque = { parar: () => void };

type Padrao = {
  /** Tons simultâneos, em hertz. Dois juntos dão o timbre de telefone. */
  frequencias: number[];
  /** Quanto tempo o tom soa, em segundos. */
  duracao: number;
  /** Silêncio depois do tom, em segundos, até repetir. */
  pausa: number;
  volume: number;
  vibrar: boolean;
};

const AMOSTRAGEM = 8000; // qualidade de telefone, e arquivo pequeno

// --------------------------------------------------------------- sessão

let microfoneEmUso = false;

/**
 * Avisa este módulo que o microfone está (ou vai estar) ligado.
 *
 * A ordem aqui é tudo. Uma página declarada como "playback" está dizendo ao
 * iPhone "eu só toco som, não gravo" — e o iPhone então **nega o microfone
 * sem nem perguntar nada para a pessoa**. Foi exatamente o que aconteceu em
 * campo: quem tocava o apito do teste primeiro não conseguia mais testar o
 * microfone, e a tela mentia dizendo que a pessoa tinha negado.
 *
 * Por isso chame `marcarMicrofoneEmUso(true)` **antes** de `getUserMedia`,
 * nunca depois, e volte para `false` se a captura não vier.
 */
export function marcarMicrofoneEmUso(ativo: boolean) {
  microfoneEmUso = ativo;
  prepararSessaoDeAudio();
}

/** Declara ao iPhone que tipo de som esta página faz. */
export function prepararSessaoDeAudio() {
  if (typeof navigator === "undefined") return;
  const sessao = (
    navigator as Navigator & { audioSession?: { type: string } }
  ).audioSession;
  if (!sessao) return;
  try {
    sessao.type = microfoneEmUso ? "play-and-record" : "playback";
  } catch {
    // navegador antigo ou valor recusado: o <audio> já resolve sozinho
  }
}

/** Como esta página está declarada agora. Só para a tela de diagnóstico. */
export function sessaoDeAudioAtual(): string {
  if (typeof navigator === "undefined") return "-";
  const sessao = (
    navigator as Navigator & { audioSession?: { type: string } }
  ).audioSession;
  return sessao?.type ?? "-";
}

/**
 * Destrava o som no primeiro toque da pessoa.
 *
 * O celular só deixa tocar áudio depois de um gesto dela. Chame isto de
 * dentro do onClick do botão que começa ou atende a chamada: a partir daí
 * o toque consegue soar sozinho quando precisar.
 */
export function desbloquearSom() {
  prepararSessaoDeAudio();
  const mudo = new Audio(urlDoWav({ frequencias: [], duracao: 0.05, pausa: 0, volume: 0, vibrar: false }));
  mudo.volume = 0;
  void mudo.play().catch(() => {});
}

/**
 * Deixa o som pronto assim que a pessoa encostar na tela pela primeira vez.
 *
 * O painel do funcionário precisa disto: a chamada chega sozinha, sem
 * ninguém ter tocado em nada naquele instante, e o celular só libera áudio
 * para uma página que já recebeu um gesto. Chame uma vez, ao montar a tela.
 */
export function prepararSomNaPrimeiraInteracao(): () => void {
  prepararSessaoDeAudio();

  const umaVez = () => {
    desbloquearSom();
    remover();
  };
  const remover = () => {
    window.removeEventListener("pointerdown", umaVez);
    window.removeEventListener("keydown", umaVez);
  };

  window.addEventListener("pointerdown", umaVez, { once: true });
  window.addEventListener("keydown", umaVez, { once: true });
  return remover;
}

// ------------------------------------------------------------------ wav

/** Monta um arquivo WAV com um ciclo do toque e devolve o endereço dele. */
function urlDoWav(padrao: Padrao): string {
  const total = Math.round((padrao.duracao + padrao.pausa) * AMOSTRAGEM);
  const comSom = Math.round(padrao.duracao * AMOSTRAGEM);
  const subida = Math.round(0.01 * AMOSTRAGEM); // evita o "clique" no início

  const bytes = new ArrayBuffer(44 + total * 2);
  const visao = new DataView(bytes);
  const texto = (posicao: number, valor: string) => {
    for (let i = 0; i < valor.length; i += 1) {
      visao.setUint8(posicao + i, valor.charCodeAt(i));
    }
  };

  // cabeçalho WAV: PCM 16 bits, mono
  texto(0, "RIFF");
  visao.setUint32(4, 36 + total * 2, true);
  texto(8, "WAVEfmt ");
  visao.setUint32(16, 16, true);
  visao.setUint16(20, 1, true);
  visao.setUint16(22, 1, true);
  visao.setUint32(24, AMOSTRAGEM, true);
  visao.setUint32(28, AMOSTRAGEM * 2, true);
  visao.setUint16(32, 2, true);
  visao.setUint16(34, 16, true);
  texto(36, "data");
  visao.setUint32(40, total * 2, true);

  const porTom = padrao.frequencias.length || 1;
  for (let i = 0; i < total; i += 1) {
    let amostra = 0;
    if (i < comSom) {
      for (const frequencia of padrao.frequencias) {
        amostra += Math.sin((2 * Math.PI * frequencia * i) / AMOSTRAGEM);
      }
      amostra /= porTom;
      // abre e fecha o volume nas pontas
      const peso = Math.min(1, i / subida, (comSom - i) / subida);
      amostra *= padrao.volume * Math.max(0, peso);
    }
    visao.setInt16(44 + i * 2, amostra * 32767, true);
  }

  return URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
}

// ---------------------------------------------------------------- toque

/** Toca o padrão em repetição até alguém chamar `parar`. */
export function tocarEmLoop(padrao: Padrao): Toque {
  prepararSessaoDeAudio();

  const url = urlDoWav(padrao);
  const audio = new Audio(url);
  audio.loop = true;
  audio.volume = 1;
  void audio.play().catch(() => {});

  let vibracao = 0;
  if (padrao.vibrar && typeof navigator.vibrate === "function") {
    const ciclo = Math.round((padrao.duracao + padrao.pausa) * 1000);
    const vibrar = () => navigator.vibrate([600, 200, 600]);
    vibrar();
    vibracao = window.setInterval(vibrar, ciclo);
  }

  return {
    parar: () => {
      audio.pause();
      audio.src = "";
      URL.revokeObjectURL(url);
      window.clearInterval(vibracao);
      if (padrao.vibrar) navigator.vibrate?.(0);
    },
  };
}

/** Um apito único, para o teste de som. Devolve false se o celular recusou. */
export async function apitar(): Promise<boolean> {
  prepararSessaoDeAudio();
  const url = urlDoWav({
    frequencias: [660, 880],
    duracao: 1.2,
    pausa: 0,
    volume: 0.5,
    vibrar: false,
  });
  const audio = new Audio(url);
  audio.volume = 1;
  try {
    await audio.play();
    audio.onended = () => URL.revokeObjectURL(url);
    return true;
  } catch {
    URL.revokeObjectURL(url);
    return false;
  }
}
