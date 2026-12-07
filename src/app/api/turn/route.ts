/**
 * Entrega as credenciais do servidor de retransmissão (TURN) da Cloudflare.
 *
 * Por que isto existe no servidor, e não no navegador: a chave do TURN é um
 * segredo de verdade. Quem a tem pode usar o retransmissor da Cloudflare
 * para passar qualquer tráfego, na conta do dono — e passado o 1 TB grátis,
 * isso vira dinheiro. Então a chave fica aqui, e o navegador recebe apenas
 * uma senha temporária, válida por uma hora.
 *
 * Pelo mesmo motivo a rota não entrega credencial para qualquer um. Precisa
 * de uma destas duas coisas:
 *
 * - `?visita=<id>` de uma visita que esteja mesmo acontecendo (`chamando`
 *   ou `dentro`). É o caso do visitante no portão e de quem atende;
 * - `Authorization: Bearer <token>` de um funcionário logado. É o caso da
 *   página de diagnóstico.
 *
 * Sem nenhuma das duas, a resposta vem sem o retransmissor — a chamada
 * ainda tenta pelo caminho direto, que funciona no mesmo Wi-Fi.
 */

/**
 * As variáveis são lidas a cada pedido, dentro da função, e não no topo do
 * arquivo. No topo, o empacotador grava o valor do momento do build: trocar
 * a chave na Vercel não teria efeito sem publicar tudo de novo.
 */
function ler(nome: string): string | undefined {
  // O nome vem por parâmetro de propósito: escrito como `process.env.X`, o
  // empacotador troca a expressão pelo valor que existia no momento do
  // build, e mudar a chave na Vercel não teria efeito até publicar de novo.
  const valor = (process.env as Record<string, string | undefined>)[nome];
  return valor?.trim() || undefined;
}

/**
 * Os dois nomes são os mesmos que aparecem no painel da Cloudflare, de
 * propósito: na primeira tentativa foi colado ali o App ID do SFU, que é
 * outro produto, e a Cloudflare respondeu "cannot find specified key".
 * Nome igual ao do painel, menos chance de pegar o valor errado.
 *
 * - `CLOUDFLARE_TURN_TOKEN`: o **Turn Token**, que identifica a chave e vai
 *   no endereço do pedido. Não é segredo, mas fica no servidor junto.
 * - `CLOUDFLARE_API_TOKEN`: o **API Token**, que é o segredo de verdade e
 *   vai no cabeçalho de autorização.
 */
function configuracao() {
  return {
    turnToken: ler("CLOUDFLARE_TURN_TOKEN"),
    apiToken: ler("CLOUDFLARE_API_TOKEN"),
    supabase: ler("NEXT_PUBLIC_SUPABASE_URL"),
    chavePublica: ler("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
  };
}

/** Pede uma senha temporária à Cloudflare. */
async function pedirACloudflare(turnToken: string, apiToken: string) {
  return fetch(
    `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(
      turnToken,
    )}/credentials/generate-ice-servers`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ ttl: VALIDADE }),
      cache: "no-store",
    },
  );
}

/** Quanto tempo a senha temporária vale. Uma conversa dura minutos. */
const VALIDADE = 3600;

import { connection } from "next/server";

export type RespostaTurn = {
  iceServers: RTCIceServer[];
  /** Há chave da Cloudflare configurada neste site? */
  configurado: boolean;
  /** Em uma palavra, por que veio (ou não veio) retransmissor. */
  motivo: "ok" | "sem-chave" | "sem-autorizacao" | "cloudflare-recusou";
  /**
   * O que a Cloudflare respondeu quando recusou. Só vai para funcionário
   * logado: é diagnóstico, não é para ficar exposto na internet. Nunca
   * contém a chave nem o segredo — só o código e a mensagem de erro.
   */
  detalhe?: string;
};

function responder(corpo: RespostaTurn) {
  return Response.json(corpo, {
    headers: { "cache-control": "no-store" },
  });
}

/** O token é de um funcionário logado de verdade? Quem responde é o Supabase. */
async function ehFuncionario(token: string | null): Promise<boolean> {
  const { supabase, chavePublica } = configuracao();
  if (!token || !supabase || !chavePublica) return false;
  try {
    const resposta = await fetch(`${supabase}/auth/v1/user`, {
      headers: { apikey: chavePublica, Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    return resposta.ok;
  } catch {
    return false;
  }
}

/**
 * Esta visita está mesmo acontecendo?
 *
 * Usa `status_da_visita`, a mesma função que o visitante já usa para saber
 * se foi liberado: ela devolve só o status, nunca a tabela.
 */
async function visitaEmAndamento(id: string | null): Promise<boolean> {
  const { supabase, chavePublica } = configuracao();
  if (!id || !supabase || !chavePublica) return false;
  // Um id que não é uuid faz o Postgres devolver erro; nem vale a viagem.
  if (!/^[0-9a-f-]{36}$/i.test(id)) return false;
  try {
    const resposta = await fetch(`${supabase}/rest/v1/rpc/status_da_visita`, {
      method: "POST",
      headers: {
        apikey: chavePublica,
        Authorization: `Bearer ${chavePublica}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ p_id: id }),
      cache: "no-store",
    });
    if (!resposta.ok) return false;
    const status = (await resposta.json()) as string | null;
    return status === "chamando" || status === "dentro";
  } catch {
    return false;
  }
}

export async function GET(pedido: Request) {
  // Sem isto o Next gera a resposta no build e serve a mesma para sempre —
  // uma senha temporária congelada, que nasce vencida. Com `cacheComponents`
  // ligado no next.config, `export const dynamic` é recusado, e `connection`
  // é o jeito de dizer "esta rota roda a cada pedido".
  await connection();

  const { turnToken, apiToken } = configuracao();
  if (!turnToken || !apiToken) {
    return responder({ iceServers: [], configurado: false, motivo: "sem-chave" });
  }

  const endereco = new URL(pedido.url);
  const token = pedido.headers.get("authorization")?.replace(/^Bearer /i, "");
  const visita = endereco.searchParams.get("visita");

  const [funcionario, emAndamento] = await Promise.all([
    ehFuncionario(token ?? null),
    visitaEmAndamento(visita),
  ]);

  if (!funcionario && !emAndamento) {
    return responder({
      iceServers: [],
      configurado: true,
      motivo: "sem-autorizacao",
    });
  }

  try {
    const resposta = await pedirACloudflare(turnToken, apiToken);

    if (!resposta.ok) {
      const texto = await resposta.text().catch(() => "");

      // Trocar os dois de lugar é o engano mais fácil de cometer e o mais
      // difícil de enxergar: a mensagem da Cloudflare é a mesma de uma
      // chave inexistente. Então a gente testa, e conta — sem usar.
      let trocados = false;
      if (resposta.status === 404) {
        trocados = (await pedirACloudflare(apiToken, turnToken).catch(
          () => null,
        ))?.ok === true;
      }

      return responder({
        iceServers: [],
        configurado: true,
        motivo: "cloudflare-recusou",
        detalhe: funcionario
          ? trocados
            ? "os dois valores estão trocados: o Turn Token está em CLOUDFLARE_API_TOKEN e vice-versa"
            : `${resposta.status} ${texto.slice(0, 300)}`
          : undefined,
      });
    }
    const dados = (await resposta.json()) as { iceServers?: RTCIceServer[] };
    const servidores = Array.isArray(dados.iceServers) ? dados.iceServers : [];
    return responder({
      iceServers: servidores,
      configurado: true,
      motivo: servidores.length ? "ok" : "cloudflare-recusou",
    });
  } catch (erro) {
    return responder({
      iceServers: [],
      configurado: true,
      motivo: "cloudflare-recusou",
      detalhe: funcionario ? `sem resposta: ${String(erro).slice(0, 200)}` : undefined,
    });
  }
}
