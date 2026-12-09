/**
 * Avisar o funcionário quando o Portalanza está fechado.
 *
 * O painel toca enquanto está aberto na tela, e isso resolve o turno de
 * quem fica sentado. Não resolve o engenheiro que está no quinto andar com
 * o celular no bolso — e é esse que o visitante quer chamar. Para o celular
 * avisar com o aplicativo fechado existe um caminho só: o aparelho assina
 * um endereço no serviço de notificação do próprio fabricante (Apple,
 * Google), e o nosso servidor manda a mensagem para lá.
 *
 * O QUE DÁ E O QUE NÃO DÁ NO IPHONE. Dá aviso na tela de bloqueio, com som
 * de notificação, com o aplicativo fechado. NÃO dá para tocar como uma
 * ligação: som próprio, toque contínuo e aquela tela cheia de "ligação
 * recebida" são coisas que o iPhone só entrega a aplicativo nativo, pela
 * mesma porta que o WhatsApp usa. Site instalado na tela inicial não
 * alcança essa porta, em nenhuma versão do iOS, com truque nenhum. O que a
 * gente faz para chegar perto é insistir: o servidor manda o aviso três
 * vezes, espaçado, enquanto a chamada continuar tocando — ver `avisarSetor`
 * no servidor.
 *
 * E SÓ FUNCIONA INSTALADO. No Safari, em aba normal, o iPhone não dá
 * notificação a site nenhum. Precisa ser pelo Compartilhar → Adicionar à
 * Tela de Início, e aberto por aquele ícone. É por isso que existe o estado
 * `instalar-primeiro` aqui embaixo: sem ele a tela diria "seu celular não
 * suporta", que é mentira e manda a pessoa desistir de algo que funciona.
 */

import { supabase } from "./supabase";

/** A chave pública do site, lida no build de propósito: é pública e fixa. */
const CHAVE_PUBLICA = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

export type EstadoAvisos =
  /** O navegador não faz isto. Nada a oferecer. */
  | "sem-suporte"
  /** iPhone em aba do Safari: precisa estar na tela inicial. */
  | "instalar-primeiro"
  /** Dá, mas ninguém ligou ainda. */
  | "desligado"
  /** A pessoa recusou. Só ela reverte, nos ajustes do celular. */
  | "negado"
  /** Ligado e assinado. */
  | "ligado"
  /** O site foi publicado sem a chave dos avisos. Problema nosso, não dela. */
  | "sem-chave"
  /** Tentou ligar e o navegador ou o banco recusaram. */
  | "falhou";

/** O aplicativo está aberto pelo ícone da tela inicial, e não numa aba? */
export function abertoComoAplicativo(): boolean {
  if (typeof window === "undefined") return false;
  const comoApp = window.matchMedia?.("(display-mode: standalone)").matches;
  // `navigator.standalone` é só do Safari do iPhone, e é o único jeito lá.
  const noIphone = (navigator as Navigator & { standalone?: boolean }).standalone;
  return Boolean(comoApp || noIphone);
}

function pareceIphone(): boolean {
  if (typeof navigator === "undefined") return false;
  // iPad moderno se apresenta como Mac; o toque é o que o entrega.
  return (
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  );
}

/** Dá para assinar neste navegador, agora? Se não, por quê. */
function impedimento(): EstadoAvisos | null {
  if (typeof window === "undefined") return "sem-suporte";
  if (!CHAVE_PUBLICA) return "sem-chave";
  if (!("serviceWorker" in navigator)) return "sem-suporte";
  if (!("PushManager" in window) || !("Notification" in window)) {
    // No iPhone isto quase sempre quer dizer "está numa aba do Safari".
    return pareceIphone() && !abertoComoAplicativo()
      ? "instalar-primeiro"
      : "sem-suporte";
  }
  return null;
}

/**
 * Converte a chave do formato do servidor para o que o navegador quer.
 *
 * O `new ArrayBuffer` explícito não é enfeite: `new Uint8Array(n)` tem tipo
 * genérico demais para o que `applicationServerKey` aceita, e o TypeScript
 * recusa. Nascendo de um ArrayBuffer, o tipo fecha sem precisar de `as`.
 */
function bytesDaChave(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
  const completo = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const bruto = atob(completo);
  const bytes = new Uint8Array(new ArrayBuffer(bruto.length));
  for (let i = 0; i < bruto.length; i += 1) bytes[i] = bruto.charCodeAt(i);
  return bytes;
}

/**
 * Registra o ajudante que fica acordado (public/sw.js).
 *
 * `updateViaCache: "none"` para o navegador não servir uma cópia velha
 * dele: é um arquivo que muda pouco, e uma versão velha presa no cache é
 * exatamente o tipo de defeito que ninguém consegue reproduzir.
 */
async function ajudante(): Promise<ServiceWorkerRegistration> {
  const registro = await navigator.serviceWorker.register("/sw.js", {
    scope: "/",
    updateViaCache: "none",
  });
  // `ready` espera ele estar de pé; sem isto o `pushManager` da primeira
  // vez pode chegar antes de existir.
  return navigator.serviceWorker.ready.then(() => registro);
}

/** Manda a assinatura para o banco. Quem é o funcionário, o banco descobre. */
async function guardar(assinatura: PushSubscription): Promise<boolean> {
  const dados = assinatura.toJSON();
  const { data, error } = await supabase.rpc("guardar_assinatura", {
    p_endpoint: dados.endpoint ?? "",
    p_p256dh: dados.keys?.p256dh ?? "",
    p_auth: dados.keys?.auth ?? "",
  });
  if (error) return false;
  return (data as { ok?: boolean } | null)?.ok === true;
}

/** Como estão os avisos neste aparelho agora. Não pede nada à pessoa. */
export async function estadoDosAvisos(): Promise<EstadoAvisos> {
  const barreira = impedimento();
  if (barreira) return barreira;

  if (Notification.permission === "denied") return "negado";
  if (Notification.permission === "default") return "desligado";

  try {
    const registro = await navigator.serviceWorker.getRegistration("/");
    const assinatura = await registro?.pushManager.getSubscription();
    return assinatura ? "ligado" : "desligado";
  } catch {
    return "desligado";
  }
}

/**
 * Liga os avisos. **Chame de dentro do onClick de um botão.**
 *
 * O iPhone só mostra o pedido de permissão em resposta a um toque da
 * pessoa. Chamado de um efeito, ao abrir a tela, o pedido é descartado sem
 * aparecer nada — e o defeito parece ser do aviso, não do momento da
 * chamada.
 */
export async function ligarAvisos(): Promise<EstadoAvisos> {
  const barreira = impedimento();
  if (barreira) return barreira;

  const permissao = await Notification.requestPermission();
  if (permissao !== "granted") {
    return permissao === "denied" ? "negado" : "desligado";
  }

  try {
    const registro = await ajudante();
    const assinatura =
      (await registro.pushManager.getSubscription()) ??
      (await registro.pushManager.subscribe({
        // Sem isto o navegador recusa: só aceita assinatura que sempre
        // mostra algo para a pessoa. É a mesma regra que o sw.js obedece.
        userVisibleOnly: true,
        applicationServerKey: bytesDaChave(CHAVE_PUBLICA),
      }));

    return (await guardar(assinatura)) ? "ligado" : "falhou";
  } catch {
    return "falhou";
  }
}

/** Desliga os avisos neste aparelho. */
export async function desligarAvisos(): Promise<EstadoAvisos> {
  try {
    const registro = await navigator.serviceWorker.getRegistration("/");
    const assinatura = await registro?.pushManager.getSubscription();
    if (assinatura) {
      // Apaga no banco ANTES de cancelar no navegador: cancelado primeiro,
      // o endereço já não existe para mandar ao banco, e a linha ficaria
      // lá para sempre recebendo recusa a cada chamada.
      await supabase.rpc("apagar_assinatura", {
        p_endpoint: assinatura.endpoint,
      });
      await assinatura.unsubscribe();
    }
    return "desligado";
  } catch {
    return "falhou";
  }
}

/**
 * Reconfirma a assinatura ao abrir o painel. Não pede permissão a ninguém.
 *
 * Serve a três coisas que acontecem de verdade:
 *
 * - o endereço do aparelho muda sozinho de vez em quando (o fabricante
 *   renova). Quem percebe é só este reenvio, porque o programinha que fica
 *   acordado não tem acesso ao login para avisar o banco por conta própria;
 * - outra pessoa entra no mesmo celular: a assinatura passa a ser dela, e
 *   as chamadas do setor certo é que tocam ali;
 * - a permissão já foi dada antes, mas a assinatura se perdeu (aplicativo
 *   reinstalado). Aqui ela volta sem incomodar ninguém.
 */
export async function reconfirmarAvisos(): Promise<void> {
  if (impedimento()) return;
  if (Notification.permission !== "granted") return;

  try {
    const registro = await ajudante();
    const assinatura =
      (await registro.pushManager.getSubscription()) ??
      (await registro.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: bytesDaChave(CHAVE_PUBLICA),
      }));
    await guardar(assinatura);
  } catch {
    // Sem internet, ou o navegador recusou agora. O painel aberto continua
    // tocando por conta própria; na próxima vez que abrir, tenta de novo.
  }
}

/** Apaga a assinatura deste aparelho antes de a pessoa sair da conta. */
export async function soltarAssinaturaAoSair(): Promise<void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  try {
    const registro = await navigator.serviceWorker.getRegistration("/");
    const assinatura = await registro?.pushManager.getSubscription();
    if (!assinatura) return;
    // Só a linha do banco sai. A assinatura do navegador fica, para quem
    // entrar depois neste celular não precisar autorizar de novo.
    await supabase.rpc("apagar_assinatura", { p_endpoint: assinatura.endpoint });
  } catch {
    // Saiu da conta sem conseguir avisar o banco. A linha morre sozinha: a
    // próxima pessoa que assinar neste aparelho sobrescreve, e sem ninguém
    // o serviço de notificação passa a recusar e `assinatura_falhou` apaga.
  }
}
