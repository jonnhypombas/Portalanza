"use client";

/**
 * A foto do visitante, tirada na hora pela câmera da frente.
 *
 * Serve para quem atende ver com quem está falando, então não aceita foto
 * da galeria: é a câmera, ali, naquele momento. Três estados, um de cada
 * vez, porque a tela é de celular e quem usa está em pé no portão:
 *
 *   vazio  -> botão "Tirar foto"
 *   câmera -> o que a câmera vê, espelhado, e o botão redondo de disparo
 *   pronta -> a foto tirada, com a opção de repetir
 *
 * A imagem sai em JPEG de 480px, que dá uns 40 KB: o suficiente para
 * reconhecer um rosto numa tela de celular, e leve para subir no 4G da
 * obra sem atrasar a chamada.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, RefreshCw, X } from "lucide-react";
import { Botao } from "./ui";

/** Lado maior da foto, em pixels. */
const TAMANHO = 480;
const QUALIDADE = 0.75;

export type Selfie = { blob: Blob; url: string };

type Estado = "vazio" | "abrindo" | "camera" | "pronta" | "sem-camera";

export function CapturaDeSelfie({
  selfie,
  aoTirar,
}: {
  selfie: Selfie | null;
  aoTirar: (selfie: Selfie | null) => void;
}) {
  const [estado, setEstado] = useState<Estado>(selfie ? "pronta" : "vazio");
  const [recado, setRecado] = useState("");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraRef = useRef<MediaStream | null>(null);

  const desligarCamera = useCallback(() => {
    cameraRef.current?.getTracks().forEach((faixa) => faixa.stop());
    cameraRef.current = null;
  }, []);

  // A câmera não pode ficar ligada depois que a pessoa sai da tela.
  useEffect(() => desligarCamera, [desligarCamera]);

  async function abrirCamera() {
    setEstado("abrindo");
    setRecado("");
    try {
      const camera = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 720 } },
        audio: false,
      });
      cameraRef.current = camera;
      setEstado("camera");
      // O <video> só existe depois que o estado muda, daí o próximo quadro.
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = camera;
          void videoRef.current.play().catch(() => {});
        }
      });
    } catch (erro) {
      const nome = (erro as { name?: string } | null)?.name ?? "";
      setEstado("sem-camera");
      setRecado(
        nome === "NotAllowedError"
          ? "A câmera não foi liberada. Autorize a câmera para este site e toque de novo."
          : nome === "NotFoundError"
            ? "Não achamos câmera neste aparelho."
            : "Não foi possível abrir a câmera. Tente de novo.",
      );
    }
  }

  function tirar() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;

    // Recorta o quadrado do meio: foto de rosto não precisa das bordas.
    const lado = Math.min(video.videoWidth, video.videoHeight);
    const tela = document.createElement("canvas");
    tela.width = TAMANHO;
    tela.height = TAMANHO;
    const pincel = tela.getContext("2d");
    if (!pincel) return;

    // Espelha, para a foto sair como a pessoa se vê na tela.
    pincel.translate(TAMANHO, 0);
    pincel.scale(-1, 1);
    pincel.drawImage(
      video,
      (video.videoWidth - lado) / 2,
      (video.videoHeight - lado) / 2,
      lado,
      lado,
      0,
      0,
      TAMANHO,
      TAMANHO,
    );

    tela.toBlob(
      (blob) => {
        if (!blob) return;
        desligarCamera();
        if (selfie) URL.revokeObjectURL(selfie.url);
        aoTirar({ blob, url: URL.createObjectURL(blob) });
        setEstado("pronta");
      },
      "image/jpeg",
      QUALIDADE,
    );
  }

  function cancelar() {
    desligarCamera();
    setEstado(selfie ? "pronta" : "vazio");
  }

  return (
    <div className="flex flex-col gap-2.5">
      <span className="px-1 text-sm font-semibold text-foreground/80">
        Sua foto
      </span>

      {estado === "camera" && (
        <div className="flex flex-col gap-3">
          <div className="relative mx-auto aspect-square w-full max-w-64 overflow-hidden rounded-3xl bg-noite">
            <video
              ref={videoRef}
              playsInline
              muted
              className="h-full w-full -scale-x-100 object-cover"
            />
            <Cantos />
          </div>
          <div className="flex items-center justify-center gap-5">
            <button
              type="button"
              onClick={cancelar}
              aria-label="Cancelar a foto"
              className="grid h-12 w-12 place-items-center rounded-full text-suave ring-1 ring-inset ring-black/10 transition active:scale-95"
            >
              <X size={20} aria-hidden />
            </button>
            <button
              type="button"
              onClick={tirar}
              aria-label="Tirar a foto"
              className="grid h-18 w-18 place-items-center rounded-full bg-brand text-white shadow-botao ring-4 ring-inset ring-white/25 transition active:scale-95"
            >
              <Camera size={26} strokeWidth={2.2} aria-hidden />
            </button>
            <span className="h-12 w-12" aria-hidden />
          </div>
        </div>
      )}

      {estado === "pronta" && selfie && (
        <div className="flex items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={selfie.url}
            alt="A foto que você tirou"
            className="h-24 w-24 shrink-0 rounded-2xl object-cover ring-1 ring-inset ring-black/10"
          />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <p className="text-sm leading-relaxed text-suave">
              É esta foto que aparece para quem atender.
            </p>
            <Botao variante="claro" onClick={() => void abrirCamera()}>
              <RefreshCw size={17} aria-hidden />
              Tirar outra
            </Botao>
          </div>
        </div>
      )}

      {(estado === "vazio" || estado === "abrindo" || estado === "sem-camera") && (
        <>
          <p className="px-1 text-sm leading-relaxed text-suave">
            Quem atender vai ver o seu rosto, como numa chamada de vídeo.
          </p>
          <Botao
            variante="claro"
            onClick={() => void abrirCamera()}
            disabled={estado === "abrindo"}
          >
            <Camera size={18} aria-hidden />
            {estado === "abrindo" ? "Abrindo a câmera…" : "Tirar foto"}
          </Botao>
        </>
      )}

      {recado && (
        <p className="px-1 text-sm leading-relaxed text-red-700">{recado}</p>
      )}
    </div>
  );
}

/** As quatro marcas de canto, para a pessoa centralizar o rosto. */
function Cantos() {
  const base = "absolute h-7 w-7 border-white/45";
  return (
    <span aria-hidden>
      <span className={`${base} left-3 top-3 rounded-tl-xl border-l-2 border-t-2`} />
      <span className={`${base} right-3 top-3 rounded-tr-xl border-r-2 border-t-2`} />
      <span className={`${base} bottom-3 left-3 rounded-bl-xl border-b-2 border-l-2`} />
      <span className={`${base} bottom-3 right-3 rounded-br-xl border-b-2 border-r-2`} />
    </span>
  );
}
