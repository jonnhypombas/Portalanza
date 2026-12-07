/**
 * Conversa por voz entre o visitante no portão e o funcionário chamado.
 *
 * O áudio vai direto de um celular para o outro (WebRTC). O banco só é
 * usado para os dois se encontrarem: as mensagens de combinação trafegam
 * por um canal do Supabase Realtime com o nome da visita.
 *
 * O servidor STUN só ensina cada celular a descobrir o próprio endereço na
 * internet. Quando os dois estão em redes fechadas — e o 4G das operadoras
 * brasileiras é uma delas, porque milhares de clientes dividem o mesmo IP —
 * isso não basta e a voz não conecta. Quem resolve é um servidor TURN, que
 * fica no meio e repassa o áudio.
 *
 * O TURN é o da Cloudflare, e a senha dele é temporária: quem a busca é
 * `servidoresDeVoz`, na rota `/api/turn`. A chave de verdade fica só no
 * servidor — ver o comentário de `src/app/api/turn/route.ts`. Sem chave
 * configurada, tudo aqui continua funcionando pelo caminho direto.
 */

import { marcarMicrofoneEmUso } from "./som";
import { supabase } from "./supabase";

export type Sinal =
  | { tipo: "atendida" }
  | { tipo: "oferta"; sdp: RTCSessionDescriptionInit }
  | { tipo: "resposta"; sdp: RTCSessionDescriptionInit }
  | { tipo: "candidato"; candidato: RTCIceCandidateInit }
  | { tipo: "encerrada" };

export type Canal = {
  enviar: (sinal: Sinal) => void;
  fechar: () => void;
};

const SERVIDORES_STUN: RTCIceServer = {
  urls: [
    "stun:stun.l.google.com:19302",
    "stun:stun1.l.google.com:19302",
    "stun:stun.cloudflare.com:3478",
  ],
};

export type ServidoresDeVoz = {
  /** O que entregar ao RTCPeerConnection. */
  servidores: RTCIceServer[];
  /** Veio retransmissor, e não só STUN? */
  temRetransmissor: boolean;
  /** Existe chave da Cloudflare configurada neste site? */
  configurado: boolean;
  motivo: string;
};

const SO_DIRETO: ServidoresDeVoz = {
  servidores: [SERVIDORES_STUN],
  temRetransmissor: false,
  configurado: false,
  motivo: "sem-resposta",
};

/**
 * A senha do retransmissor vale uma hora; guardar evita uma ida ao servidor
 * a cada chamada. Quando não veio retransmissor, guarda por pouco tempo:
 * pode ter sido só falta de autorização, e a próxima tentativa tem.
 */
let guardados: { valor: ServidoresDeVoz; validoAte: number } | null = null;

/**
 * Busca os servidores para esta chamada.
 *
 * `visitaId` é o que autoriza o visitante, que não tem login. Quem está
 * logado é reconhecido pelo token, sem precisar passar nada.
 */
export async function servidoresDeVoz(
  visitaId?: string | null,
): Promise<ServidoresDeVoz> {
  if (guardados && Date.now() < guardados.validoAte) return guardados.valor;

  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    const endereco = visitaId
      ? `/api/turn?visita=${encodeURIComponent(visitaId)}`
      : "/api/turn";

    const resposta = await fetch(endereco, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      cache: "no-store",
    });
    if (resposta.ok) {
      const corpo = (await resposta.json()) as {
        iceServers?: RTCIceServer[];
        configurado?: boolean;
        motivo?: string;
      };
      const vindos = Array.isArray(corpo.iceServers) ? corpo.iceServers : [];
      const valor: ServidoresDeVoz = {
        servidores: [SERVIDORES_STUN, ...vindos],
        temRetransmissor: vindos.length > 0,
        configurado: Boolean(corpo.configurado),
        motivo: corpo.motivo ?? "ok",
      };
      guardados = {
        valor,
        validoAte: Date.now() + (valor.temRetransmissor ? 45 : 1) * 60_000,
      };
      return valor;
    }
  } catch {
    // servidor fora do ar, sem internet: segue pelo caminho direto
  }

  guardados = { valor: SO_DIRETO, validoAte: Date.now() + 30_000 };
  return SO_DIRETO;
}

/** Esquece a senha guardada. Útil quando o funcionário entra ou sai. */
export function esquecerServidoresDeVoz() {
  guardados = null;
}

/** Canal de combinação da chamada, um por visita. */
export function abrirCanal(
  visitaId: string,
  aoReceber: (sinal: Sinal) => void,
): Canal {
  const canal = supabase.channel(`chamada-${visitaId}`, {
    config: { broadcast: { self: false } },
  });

  canal
    .on("broadcast", { event: "sinal" }, ({ payload }) => {
      aoReceber(payload as Sinal);
    })
    .subscribe();

  return {
    enviar: (sinal) => {
      void canal.send({ type: "broadcast", event: "sinal", payload: sinal });
    },
    fechar: () => {
      void supabase.removeChannel(canal);
    },
  };
}

/** Por que o microfone não veio, para a tela poder explicar direito. */
export type MotivoMicrofone =
  | "ok"
  /** A pessoa recusou, ou o navegador tem o site bloqueado nas configurações. */
  | "negado"
  /** O aparelho não tem microfone, ou o navegador não enxerga nenhum. */
  | "sem-aparelho"
  /** Outro aplicativo está com o microfone (uma ligação normal, por exemplo). */
  | "ocupado"
  /** Navegador sem suporte, ou página aberta sem https. */
  | "indisponivel"
  /** Deu erro e o navegador não disse qual. */
  | "falhou";

export type ResultadoMicrofone = {
  microfone: MediaStream | null;
  motivo: MotivoMicrofone;
};

/**
 * O microfone já autorizado, guardado para não pedir de novo.
 *
 * Enquanto a página fica aberta, a primeira autorização serve para tudo:
 * o teste de voz, a chamada, a chamada seguinte. Pedir duas vezes é o que
 * fazia o celular mostrar a janelinha de autorização repetidamente.
 */
let microfoneGuardado: MediaStream | null = null;

function estaVivo(faixas: MediaStream | null): boolean {
  return Boolean(
    faixas?.getAudioTracks().some((faixa) => faixa.readyState === "live"),
  );
}

function motivoDoErro(erro: unknown): MotivoMicrofone {
  const nome = (erro as { name?: string } | null)?.name ?? "";
  if (nome === "NotAllowedError" || nome === "SecurityError") return "negado";
  if (nome === "NotFoundError" || nome === "OverconstrainedError") {
    return "sem-aparelho";
  }
  if (nome === "NotReadableError" || nome === "AbortError") return "ocupado";
  return "falhou";
}

/**
 * Pede o microfone — ou devolve na hora o que já foi autorizado antes.
 *
 * `marcarMicrofoneEmUso(true)` vem **antes** da captura de propósito: o
 * iPhone decide se libera o microfone pelo tipo de sessão de áudio que a
 * página declarou, e uma página declarada como "playback" é recusada sem
 * pergunta nenhuma. Ver o comentário em `som.ts`.
 */
export async function pedirMicrofone(): Promise<ResultadoMicrofone> {
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices?.getUserMedia
  ) {
    return { microfone: null, motivo: "indisponivel" };
  }

  if (estaVivo(microfoneGuardado)) {
    marcarMicrofoneEmUso(true);
    return { microfone: microfoneGuardado, motivo: "ok" };
  }

  marcarMicrofoneEmUso(true);
  try {
    const microfone = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    });
    microfoneGuardado = microfone;
    return { microfone, motivo: "ok" };
  } catch (erro) {
    microfoneGuardado = null;
    marcarMicrofoneEmUso(false);
    return { microfone: null, motivo: motivoDoErro(erro) };
  }
}

/** Pede o microfone. Devolve null quando a pessoa nega ou não há microfone. */
export async function capturarMicrofone(): Promise<MediaStream | null> {
  return (await pedirMicrofone()).microfone;
}

/**
 * O navegador já tem resposta guardada para este site?
 *
 * Serve para a tela saber, antes de pedir, se vai aparecer a janelinha de
 * autorização. Nem todo navegador responde; aí volta "nao-sei".
 */
export async function autorizacaoDoMicrofone(): Promise<
  "liberado" | "bloqueado" | "vai-perguntar" | "nao-sei"
> {
  if (estaVivo(microfoneGuardado)) return "liberado";
  if (typeof navigator === "undefined" || !navigator.permissions) return "nao-sei";
  try {
    const estado = await navigator.permissions.query({
      name: "microphone" as PermissionName,
    });
    if (estado.state === "granted") return "liberado";
    if (estado.state === "denied") return "bloqueado";
    return "vai-perguntar";
  } catch {
    return "nao-sei";
  }
}

/** Desliga o microfone e esquece o que estava guardado. */
export function liberarMicrofone() {
  microfoneGuardado?.getTracks().forEach((faixa) => faixa.stop());
  microfoneGuardado = null;
  marcarMicrofoneEmUso(false);
}

type OpcoesConexao = {
  /** De `servidoresDeVoz`. Sem eles a chamada só funciona no mesmo Wi-Fi. */
  servidores: RTCIceServer[];
  microfone: MediaStream | null;
  aoGerarCandidato: (candidato: RTCIceCandidateInit) => void;
  aoChegarAudio: (faixa: MediaStream) => void;
  aoMudarEstado?: (estado: RTCPeerConnectionState) => void;
};

export function criarConexao({
  servidores,
  microfone,
  aoGerarCandidato,
  aoChegarAudio,
  aoMudarEstado,
}: OpcoesConexao): RTCPeerConnection {
  const conexao = new RTCPeerConnection({ iceServers: servidores });

  microfone
    ?.getAudioTracks()
    .forEach((faixa) => conexao.addTrack(faixa, microfone));

  // Garante que haja um canal de áudio mesmo se o microfone foi negado,
  // para continuar ouvindo o outro lado.
  if (!microfone) conexao.addTransceiver("audio", { direction: "recvonly" });

  conexao.onicecandidate = (evento) => {
    if (evento.candidate) aoGerarCandidato(evento.candidate.toJSON());
  };

  conexao.ontrack = (evento) => {
    if (evento.streams[0]) aoChegarAudio(evento.streams[0]);
  };

  conexao.onconnectionstatechange = () => {
    aoMudarEstado?.(conexao.connectionState);
  };

  return conexao;
}

/**
 * Põe o áudio do outro lado para tocar. Devolve false quando o celular
 * recusa tocar sozinho (política de autoplay do iPhone) — nesse caso a tela
 * precisa oferecer um botão, porque só um toque da pessoa libera o som.
 */
export async function ligarAudio(
  elemento: HTMLAudioElement | null,
  faixa: MediaStream,
): Promise<boolean> {
  if (!elemento) return false;
  elemento.srcObject = faixa;
  elemento.volume = 1;
  elemento.muted = false;
  try {
    await elemento.play();
    return true;
  } catch {
    return false;
  }
}

export type Diagnostico = {
  /** Endereço do aparelho dentro da própria rede. Sempre aparece. */
  local: number;
  /** Endereço público visto pela internet. Falta = nem o STUN respondeu. */
  publico: number;
  /** Caminho pelo retransmissor. Sem isto, 4G com 4G costuma falhar. */
  retransmissor: number;
  /** Primeiro erro de rede, quando houver. */
  erro: string | null;
};

/**
 * Checa o que este celular consegue na rede em que está, sem precisar de
 * ninguém do outro lado: é o teste da página /teste-de-voz.
 */
export async function testarRede(segundos = 8): Promise<Diagnostico> {
  const { servidores } = await servidoresDeVoz();
  return new Promise((resolver) => {
    const resultado: Diagnostico = {
      local: 0,
      publico: 0,
      retransmissor: 0,
      erro: null,
    };

    let conexao: RTCPeerConnection;
    try {
      conexao = new RTCPeerConnection({ iceServers: servidores });
    } catch {
      resultado.erro = "Este navegador não faz chamadas de voz.";
      resolver(resultado);
      return;
    }

    conexao.addTransceiver("audio", { direction: "recvonly" });

    conexao.onicecandidate = (evento) => {
      const tipo = evento.candidate?.type;
      if (tipo === "host") resultado.local += 1;
      if (tipo === "srflx" || tipo === "prflx") resultado.publico += 1;
      if (tipo === "relay") resultado.retransmissor += 1;
    };

    conexao.onicecandidateerror = (evento) => {
      const e = evento as RTCPeerConnectionIceErrorEvent;
      if (!resultado.erro) resultado.erro = `${e.errorCode} ${e.errorText}`;
    };

    const terminar = () => {
      conexao.onicecandidate = null;
      conexao.onicecandidateerror = null;
      conexao.close();
      resolver(resultado);
    };

    window.setTimeout(terminar, segundos * 1000);

    void conexao
      .createOffer()
      .then((oferta) => conexao.setLocalDescription(oferta))
      .catch(() => {
        resultado.erro = "Não foi possível iniciar o teste.";
        terminar();
      });
  });
}

export function encerrarConexao(
  conexao: RTCPeerConnection | null,
  microfone: MediaStream | null,
) {
  // Desligar o microfone no fim da chamada é de propósito: ninguém quer a
  // bolinha de "gravando" acesa depois de desligar. A autorização em si
  // continua valendo, então a chamada seguinte não pergunta de novo.
  if (microfone) {
    microfone.getTracks().forEach((faixa) => faixa.stop());
    liberarMicrofone();
  }
  if (!conexao) return;
  conexao.onicecandidate = null;
  conexao.ontrack = null;
  conexao.onconnectionstatechange = null;
  conexao.close();
}
