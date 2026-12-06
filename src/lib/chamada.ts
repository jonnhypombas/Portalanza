/**
 * Conversa por voz entre o visitante no portão e o funcionário chamado.
 *
 * O áudio vai direto de um celular para o outro (WebRTC). O banco só é
 * usado para os dois se encontrarem: as mensagens de combinação trafegam
 * por um canal do Supabase Realtime com o nome da visita.
 *
 * Limite conhecido: só há servidores STUN. Em redes muito fechadas, os
 * dois aparelhos podem não conseguir falar direto e a voz não conecta.
 * A correção é contratar um servidor TURN, que repassa o áudio.
 */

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

const SERVIDORES_ICE: RTCIceServer[] = [
  {
    urls: [
      "stun:stun.l.google.com:19302",
      "stun:stun1.l.google.com:19302",
      "stun:stun.cloudflare.com:3478",
    ],
  },
];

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

/** Pede o microfone. Devolve null quando a pessoa nega ou não há microfone. */
export async function capturarMicrofone(): Promise<MediaStream | null> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices) return null;
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    });
  } catch {
    return null;
  }
}

type OpcoesConexao = {
  microfone: MediaStream | null;
  aoGerarCandidato: (candidato: RTCIceCandidateInit) => void;
  aoChegarAudio: (faixa: MediaStream) => void;
  aoMudarEstado?: (estado: RTCPeerConnectionState) => void;
};

export function criarConexao({
  microfone,
  aoGerarCandidato,
  aoChegarAudio,
  aoMudarEstado,
}: OpcoesConexao): RTCPeerConnection {
  const conexao = new RTCPeerConnection({ iceServers: SERVIDORES_ICE });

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

export function encerrarConexao(
  conexao: RTCPeerConnection | null,
  microfone: MediaStream | null,
) {
  microfone?.getTracks().forEach((faixa) => faixa.stop());
  if (!conexao) return;
  conexao.onicecandidate = null;
  conexao.ontrack = null;
  conexao.onconnectionstatechange = null;
  conexao.close();
}
