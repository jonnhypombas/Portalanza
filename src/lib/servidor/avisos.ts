/**
 * Manda o aviso para o celular de quem foi chamado. Roda só no servidor.
 *
 * Quem chama isto é /api/chamar, depois de a visita já existir no banco e
 * depois de a resposta já ter saído para o visitante — ver `after` na rota.
 * O visitante não espera por isto, e com razão: o aviso é para o outro lado.
 *
 * COMO SE FAZ BARULHO DE TELEFONE COM UMA FERRAMENTA QUE NÃO TOCA.
 * Uma notificação faz um som e cala. Telefone insiste, e é a insistência
 * que faz a pessoa tirar o celular do bolso. Então aqui a mesma chamada é
 * avisada quatro vezes, em 0, 12, 25 e 40 segundos — e antes de cada
 * repetição a gente pergunta ao banco se a visita ainda está "chamando".
 * Atendida, recusada ou desistida, para na hora. Não é uma ligação de
 * verdade, e não vai ser; é o mais perto que um site instalado chega.
 *
 * OS AVISOS VENCEM EM 90 SEGUNDOS, de propósito. Celular sem sinal faz o
 * serviço da Apple guardar a mensagem e entregar quando voltar. Um aviso de
 * "tem alguém no portão" entregue meia hora depois não é informação, é
 * armadilha: manda a pessoa correr até um portão vazio. Noventa segundos é
 * o mesmo prazo que o painel usa para parar de tocar uma chamada.
 */

// Importado por nome, e não como `webpush` inteiro: a biblioteca é do
// formato antigo (CommonJS) e o empacotador do Next recusa `import x from`
// nela — "Export default doesn't exist in target module".
import { sendNotification, setVapidDetails } from "web-push";
import { buscarSetor } from "../setores";

/** Lida a cada pedido, com o nome por parâmetro: ver o comentário em /api/turn. */
function ler(nome: string): string | undefined {
  const valor = (process.env as Record<string, string | undefined>)[nome];
  return valor?.trim() || undefined;
}

/**
 * Quando cada repetição sai, em segundos desde a chamada.
 *
 * Quatro avisos até 40 segundos, dentro dos 60 que o visitante espera antes
 * de desistir. Avisar depois disso seria avisar sobre quem já foi embora.
 */
const REPETICOES = [0, 12, 25, 40];

/** O aviso vence depois disto, em segundos. */
const VALIDADE = 90;

type Assinatura = { endpoint: string; p256dh: string; auth: string };

type Chamada = {
  ok?: boolean;
  motivo?: string;
  status?: string;
  nome?: string;
  empresa?: string | null;
  setor_id?: string;
  assinaturas?: Assinatura[];
};

function configuracao() {
  return {
    supabase: ler("NEXT_PUBLIC_SUPABASE_URL"),
    chavePublica: ler("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
    chaveDoServidor: ler("PORTALANZA_CHAVE_DO_SERVIDOR"),
    vapidPublica: ler("NEXT_PUBLIC_VAPID_PUBLIC_KEY"),
    vapidPrivada: ler("VAPID_PRIVATE_KEY"),
  };
}

/** Fala com o banco como a rota fala: chave publicável, por função. */
async function chamarFuncao(
  nome: string,
  corpo: Record<string, unknown>,
): Promise<unknown | null> {
  const { supabase, chavePublica } = configuracao();
  if (!supabase || !chavePublica) return null;
  try {
    const resposta = await fetch(`${supabase}/rest/v1/rpc/${nome}`, {
      method: "POST",
      headers: {
        apikey: chavePublica,
        Authorization: `Bearer ${chavePublica}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(corpo),
      cache: "no-store",
    });
    if (!resposta.ok) return null;
    return await resposta.json();
  } catch {
    return null;
  }
}

/** O que aparece na tela de bloqueio. Sem CPF e sem telefone, de propósito. */
function recado(chamada: Chamada) {
  const setor = buscarSetor(chamada.setor_id ?? "")?.nome ?? chamada.setor_id;
  const quem = chamada.nome?.trim() || "Alguém";
  const empresa = chamada.empresa?.trim();
  return {
    titulo: `${quem} está no portão`,
    corpo: empresa ? `${empresa} · chamando ${setor}` : `Chamando ${setor}`,
  };
}

/**
 * O endereço do aparelho morreu de vez?
 *
 * 404 e 410 são as duas respostas que querem dizer "este endereço não
 * existe mais" — aplicativo desinstalado, avisos desligados nos ajustes,
 * aparelho trocado. Qualquer outro código pode ser passageiro, e aí a linha
 * ganha uma falha e só sai na terceira.
 */
function morreu(erro: unknown): boolean {
  const codigo = (erro as { statusCode?: number })?.statusCode;
  return codigo === 404 || codigo === 410;
}

/** Mesmo assunto nas quatro repetições: o serviço troca a antiga pela nova. */
function assunto(visita: string): string {
  return `v${visita.replace(/-/g, "").slice(0, 24)}`;
}

async function mandar(
  assinaturas: Assinatura[],
  visita: string,
  texto: { titulo: string; corpo: string },
  chaveDoServidor: string,
) {
  const carga = JSON.stringify({ ...texto, visita, url: "/painel" });

  await Promise.all(
    assinaturas.map(async (a) => {
      try {
        await sendNotification(
          {
            endpoint: a.endpoint,
            keys: { p256dh: a.p256dh, auth: a.auth },
          },
          carga,
          {
            TTL: VALIDADE,
            // "high" para o serviço entregar na hora, e não juntar com
            // outras mensagens para economizar bateria. Campainha não pode
            // esperar a próxima leva.
            //
            // Vai como opção, e não como cabeçalho: a biblioteca escreve o
            // cabeçalho `Urgency` por cima no fim, sempre, e um `Urgency`
            // posto à mão some sem avisar. O teste pegou isso — chegava
            // "normal" no aparelho falso.
            urgency: "high",
            topic: assunto(visita),
          },
        );
      } catch (erro) {
        await chamarFuncao("assinatura_falhou", {
          p_endpoint: a.endpoint,
          p_chave: chaveDoServidor,
          p_definitivo: morreu(erro),
        });
      }
    }),
  );
}

function esperar(segundos: number) {
  return new Promise((pronto) => setTimeout(pronto, segundos * 1000));
}

/**
 * Avisa o setor chamado, e insiste enquanto a chamada estiver tocando.
 *
 * Devolve quantos avisos saíram, para o teste poder conferir. Nunca lança:
 * falhar em avisar não pode derrubar a chamada, que já está no banco e já
 * está tocando no painel de quem tem a tela aberta.
 */
export async function avisarSetor(visita: string): Promise<number> {
  const { chaveDoServidor, vapidPublica, vapidPrivada } = configuracao();
  if (!chaveDoServidor || !vapidPublica || !vapidPrivada) return 0;

  // O "assunto" identifica o remetente para a Apple e para a Google. Tem de
  // ser um endereço https ou um mailto; o do site serve e não expõe
  // o e-mail de ninguém.
  setVapidDetails(
    "https://portalanza.vercel.app",
    vapidPublica,
    vapidPrivada,
  );

  let enviados = 0;

  for (let i = 0; i < REPETICOES.length; i += 1) {
    if (i > 0) await esperar(REPETICOES[i] - REPETICOES[i - 1]);

    const chamada = (await chamarFuncao("assinaturas_da_chamada", {
      p_visita: visita,
      p_chave: chaveDoServidor,
    })) as Chamada | null;

    if (!chamada?.ok) return enviados;
    // Atendida, recusada, desistida: o celular já não precisa insistir.
    if (chamada.status !== "chamando") return enviados;

    const assinaturas = chamada.assinaturas ?? [];
    if (assinaturas.length === 0) return enviados;

    await mandar(assinaturas, visita, recado(chamada), chaveDoServidor);
    enviados += assinaturas.length;
  }

  return enviados;
}
