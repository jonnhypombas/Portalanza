/**
 * A rota que o leitor facial do portão chama.
 *
 * O leitor reconhece o rosto com a câmera dele e pergunta aqui se libera —
 * é o "Modo Pro" da Control iD. Quem decide é o banco, em `decidir_acesso`.
 * O desenho inteiro está em RECONHECIMENTO-FACIAL.md, na raiz do projeto.
 *
 * O CAMINHO É UM CURINGA de propósito. No aparelho se configura um servidor
 * (endereço, porta e caminho), e ele mesmo acrescenta o nome do evento no
 * fim. Configurando o caminho como `/api/acesso/<segredo>`, o pedido chega
 * em `/api/acesso/<segredo>/new_user_identified.fcgi`. Daí o `[...caminho]`:
 * o primeiro pedaço é o segredo do leitor, o último é o evento.
 *
 * O segredo vai no endereço porque é o que o equipamento sabe fazer: ele não
 * manda cabeçalho de autorização. Não é o ideal, e é por isso que o segredo
 * não serve para ler nada — só para perguntar se um código pode passar. Ver
 * o comentário no alto da migração 0006.
 */

import { connection } from "next/server";

/**
 * Os códigos de evento do equipamento. São os números que ele entende; os
 * nomes aqui são nossos.
 */
const EVENTO = {
  /** Acesso concedido. */
  liberado: 7,
  /** Acesso negado. */
  negado: 6,
  /** Não identificado. */
  naoIdentificado: 3,
} as const;

/**
 * As variáveis são lidas dentro da função, com o nome por parâmetro: escrito
 * como `process.env.X`, o empacotador grava o valor do momento do build.
 * Mesmo motivo de `src/app/api/turn/route.ts`.
 */
function ler(nome: string): string | undefined {
  const valor = (process.env as Record<string, string | undefined>)[nome];
  return valor?.trim() || undefined;
}

type Decisao = {
  leitor: boolean;
  liberado?: boolean;
  motivo?: string;
  recado?: string | null;
  nome?: string | null;
  portao?: string;
  sentido?: string;
  acao?: string;
  parametros?: string;
  repetido?: boolean;
};

/** O que o aparelho espera de volta: a "Mensagem de Retorno". */
function mensagemDeRetorno({
  evento,
  codigo,
  nome,
  portal,
  acoes,
  recado,
}: {
  evento: number;
  codigo: number;
  nome: string;
  portal: number;
  acoes: { action: string; parameters: string }[];
  recado: string;
}) {
  return Response.json(
    {
      result: {
        event: evento,
        user_id: codigo,
        user_name: nome,
        user_image: false,
        portal_id: portal,
        actions: acoes,
        message: recado,
      },
    },
    { headers: { "cache-control": "no-store" } },
  );
}

/**
 * Nega a passagem, mas respondendo 200.
 *
 * Parece errado responder "ok" para um leitor que não é nosso, mas é o
 * contrário: se a resposta for um erro, o aparelho conta como falha de
 * comunicação e, depois de três, entra em modo de contingência — e aí passa
 * a decidir sozinho, com o cadastro guardado nele. Ou seja: um leitor com o
 * segredo errado começaria a ABRIR o portão por conta própria.
 *
 * Negando com 200, o portão fica fechado para todo mundo naquele leitor. É
 * barulhento, alguém liga reclamando em dez minutos, e ninguém entra sem
 * decisão nossa. Falha fechada é o que se quer numa catraca.
 */
function negar(codigo: number, portal: number, recado: string, nome = "") {
  return mensagemDeRetorno({
    evento: EVENTO.negado,
    codigo,
    nome,
    portal,
    acoes: [],
    recado,
  });
}

/** Pergunta ao banco. Devolve `null` quando o banco não respondeu. */
async function decidir(
  segredo: string,
  codigo: number,
  confianca: number | null,
  evento: string | null,
  deviceId: string | null,
): Promise<Decisao | null> {
  const supabase = ler("NEXT_PUBLIC_SUPABASE_URL");
  const chave = ler("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  if (!supabase || !chave) return null;

  try {
    const resposta = await fetch(`${supabase}/rest/v1/rpc/decidir_acesso`, {
      method: "POST",
      headers: {
        apikey: chave,
        Authorization: `Bearer ${chave}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        p_segredo: segredo,
        p_codigo: codigo,
        p_confianca: confianca,
        p_evento: evento,
        p_device_id: deviceId,
      }),
      cache: "no-store",
    });
    if (!resposta.ok) return null;
    return (await resposta.json()) as Decisao;
  } catch {
    return null;
  }
}

function numero(valor: string | null): number | null {
  if (valor === null || valor.trim() === "") return null;
  const n = Number(valor);
  return Number.isFinite(n) ? n : null;
}

export async function POST(
  pedido: Request,
  { params }: { params: Promise<{ caminho: string[] }> },
) {
  // Sem isto o Next tenta gerar a resposta no build. Com `cacheComponents`
  // ligado, `export const dynamic` é recusado e `connection` é o jeito de
  // dizer "esta rota roda a cada pedido". Igual em /api/turn.
  await connection();

  const { caminho } = await params;
  const segredo = caminho[0] ?? "";
  const evento = caminho[caminho.length - 1] ?? "";

  // O aparelho bate aqui de minuto em minuto enquanto está em contingência,
  // e volta ao normal com qualquer resposta de sucesso. Então esta é a
  // resposta mais importante do arquivo: é ela que tira a obra do modo em
  // que o portão decide sozinho.
  if (evento === "device_is_alive.fcgi") {
    return Response.json({}, { headers: { "cache-control": "no-store" } });
  }

  if (evento !== "new_user_identified.fcgi") {
    // Outro evento do catálogo do equipamento (cartão, QR, senha). Respondemos
    // sucesso sem ação: o portão não abre, e o aparelho não entra em
    // contingência por achar que o servidor caiu.
    return Response.json({}, { headers: { "cache-control": "no-store" } });
  }

  const corpo = new URLSearchParams(await pedido.text());
  const codigo = numero(corpo.get("user_id")) ?? 0;
  const portal = numero(corpo.get("portal_id")) ?? 1;
  const confianca = numero(corpo.get("confidence"));
  const eventoDoAparelho = numero(corpo.get("event"));
  const uuid = corpo.get("uuid");
  const deviceId = corpo.get("device_id");

  if (!segredo) {
    return negar(codigo, portal, "Leitor sem configuração. Chame o suporte.");
  }

  // O próprio aparelho já diz quando não reconheceu ninguém. Nesse caso não
  // há a quem aplicar regra: não existe código 0 no cadastro.
  if (eventoDoAparelho === EVENTO.naoIdentificado || codigo === 0) {
    return negar(codigo, portal, "Não reconhecido. Procure a portaria.");
  }

  const decisao = await decidir(segredo, codigo, confianca, uuid, deviceId);

  // O banco não respondeu. Aqui NÃO se responde 200: a gente não sabe se
  // essa pessoa pode entrar, e inventar uma resposta é o pior dos mundos.
  // Com um erro, o aparelho tenta de novo e, se o problema persistir, cai na
  // contingência e decide com o cadastro que tem guardado — a obra continua
  // funcionando com a informação de ontem, que é o compromisso certo.
  if (!decisao) {
    return Response.json(
      { erro: "sem resposta do banco" },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }

  if (!decisao.leitor) {
    return negar(
      codigo,
      portal,
      decisao.motivo === "aparelho_diferente"
        ? "Aparelho não confere. Chame o suporte."
        : "Leitor não autorizado. Chame o suporte.",
    );
  }

  const nome = decisao.nome ?? "";
  const recado = decisao.recado ?? (decisao.liberado ? "Liberado" : "Acesso negado");

  if (!decisao.liberado) {
    return negar(codigo, portal, recado, nome);
  }

  return mensagemDeRetorno({
    evento: EVENTO.liberado,
    codigo,
    nome,
    portal,
    acoes: [
      {
        action: decisao.acao ?? "sec_box",
        parameters: decisao.parametros ?? "id=65793, reason=1",
      },
    ],
    recado,
  });
}

/**
 * Alguns firmwares conferem o servidor com um GET antes de usá-lo. Responder
 * algo simples evita que o aparelho considere o endereço inválido — e serve
 * para a gente testar no navegador se a rota está no ar.
 */
export async function GET() {
  await connection();
  return Response.json(
    { portalanza: "rota de acesso dos leitores faciais", pronto: true },
    { headers: { "cache-control": "no-store" } },
  );
}
