"use client";

import { useEffect } from "react";
import { guardarCodigoDoEndereco } from "@/lib/obra";

/**
 * Guarda o código da obra que veio no endereço e não desenha nada.
 *
 * Serve para o QR do portão poder apontar para a página inicial
 * (`/?obra=xxxx`) e não só para `/visitante?obra=xxxx`: a página inicial é
 * um componente de servidor e não lê o endereço do navegador sozinha.
 */
export function GuardarObra() {
  useEffect(() => {
    guardarCodigoDoEndereco();
  }, []);
  return null;
}
