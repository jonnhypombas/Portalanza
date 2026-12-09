/**
 * Abre a chamada do visitante.
 *
 * Por que passar por aqui, em vez de o navegador falar direto com o banco
 * como antes: o Cloudflare Turnstile só pode ser conferido no servidor, com
 * a chave secreta. Então o pedido entra aqui, a ficha do desafio é conferida
 * com a Cloudflare, e só então a rota chama `abrir_visita` no banco.
 *
 * O QUE ESTA ROTA NÃO É. Ela não é a barreira de segurança. A chave
 * publicável do Supabase está no HTML do site — sempre esteve, é assim que
 * funciona —, então quem souber ler a página consegue chamar `abrir_visita`
 * direto, sem passar pelo Turnstile. Quem segura de verdade é o banco, na
 * migração 0012: o código da obra tem de existir, são no máximo 5 chamadas
 * por telefone por hora e 40 na obra por hora. O Turnstile é a camada que
 * encarece o programa automático que usa a tela normal. É útil, e é honesto
 * dizer que é a camada mais fraca das três.
 *
 * E POR ISSO ELA É TOLERANTE COM A FICHA AUSENTE. Se a ficha chega e é
 * inválida, recusa. Se não chega nenhuma — o script da Cloudflare não
 * carregou no 4G da obra, por exemplo —, a chamada passa e os limites do
 * banco fazem o trabalho. A alternativa seria deixar alguém parado no
 * portão, sem conseguir tocar a campainha, porque um script de terceiro não
 * baixou. Entre as duas, e sabendo que a camada é contornável de outro jeito
 * mesmo, a campainha tem de funcionar. É a mesma escolha da foto da selfie,
 * que também não segura a chamada quando falha.
 */

import { after, connection } from "next/server";
import { avisarSetor } from "@/lib/servidor/avisos";

/**
 * Quanto tempo esta rota pode ficar de pé.
 *
 * A resposta ao visitante sai em menos de um segundo. O que precisa de
 * tempo é o `after` lá embaixo: ele continua rodando depois da resposta,
 * insistindo no aviso do celular até 40 segundos. Sem este limite maior a
 * Vercel cortaria a função no meio e só o primeiro aviso sairia.
 */
export const maxDuration = 60;

/**
 * As variáveis são lidas dentro da função, com o nome por parâmetro: escrito
 * como `process.env.X`, o empacotador grava o valor do momento do build.
 * Mesmo motivo de /api/turn e /api/acesso.
 */
function ler(nome: string): string | undefined {
  const valor = (process.env as Record<string, string | undefined>)[nome];
  return valor?.trim() || undefined;
}

type Pedido = {
  id?: unknown;
  obra?: unknown;
  nome?: unknown;
  empresa?: unknown;
  telefone?: unknown;
  motivo?: unknown;
  setor_id?: unknown;
  cpf?: unknown;
  tem_selfie?: unknown;
  turnstile?: unknown;
};

/** Texto, cortado no tamanho. O banco também confere; aqui é para não
 *  carregar megabyte de ninguém até lá. */
function texto(valor: unknown, limite: number): string {
  return typeof valor === "string" ? valor.slice(0, limite) : "";
}

function responder(ok: boolean, motivo: string) {
  return Response.json({ ok, motivo }, { headers: { "cache-control": "no-store" } });
}

/** A ficha do desafio é boa? Só é chamada quando existe ficha e segredo. */
async function fichaValida(
  segredo: string,
  ficha: string,
  ip: string | null,
): Promise<boolean> {
  try {
    const resposta = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          secret: segredo,
          response: ficha,
          ...(ip ? { remoteip: ip } : {}),
        }),
        cache: "no-store",
      },
    );
    if (!resposta.ok) return false;
    const dados = (await resposta.json()) as { success?: boolean };
    return dados.success === true;
  } catch {
    // A Cloudflare não respondeu. Mesma escolha do comentário do alto: a
    // campainha não pode depender da disponibilidade de terceiro.
    return true;
  }
}

export async function POST(pedido: Request) {
  // Sem isto o Next tenta gerar a resposta no build. Com `cacheComponents`
  // ligado, `export const dynamic` é recusado e `connection` é o jeito de
  // dizer "esta rota roda a cada pedido".
  await connection();

  const corpo = (await pedido.json().catch(() => null)) as Pedido | null;
  if (!corpo) return responder(false, "pedido_invalido");

  const id = texto(corpo.id, 40);
  if (!/^[0-9a-f-]{36}$/i.test(id)) return responder(false, "pedido_invalido");

  const ficha = texto(corpo.turnstile, 2048);
  const segredo = ler("TURNSTILE_SECRET_KEY");
  if (segredo && ficha) {
    const ip =
      pedido.headers.get("cf-connecting-ip") ??
      pedido.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      null;
    if (!(await fichaValida(segredo, ficha, ip))) {
      return responder(false, "turnstile_recusou");
    }
  }

  const supabase = ler("NEXT_PUBLIC_SUPABASE_URL");
  const chave = ler("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  if (!supabase || !chave) return responder(false, "sem_banco");

  try {
    const resposta = await fetch(`${supabase}/rest/v1/rpc/abrir_visita`, {
      method: "POST",
      headers: {
        apikey: chave,
        Authorization: `Bearer ${chave}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        p_id: id,
        p_codigo_obra: texto(corpo.obra, 40),
        p_nome: texto(corpo.nome, 120),
        p_empresa: texto(corpo.empresa, 120) || null,
        p_telefone: texto(corpo.telefone, 30),
        p_motivo: texto(corpo.motivo, 500),
        p_setor_id: texto(corpo.setor_id, 40),
        p_cpf: texto(corpo.cpf, 20),
        p_tem_selfie: corpo.tem_selfie === true,
      }),
      cache: "no-store",
    });

    if (!resposta.ok) return responder(false, "banco_recusou");

    const dados = (await resposta.json()) as { ok?: boolean; motivo?: string };

    /*
     * A chamada entrou. Agora avisa o celular de quem foi chamado.
     *
     * `after` roda isto DEPOIS de a resposta já ter saído, e é o detalhe que
     * importa: quem está no portão não pode esperar o aviso ser entregue à
     * Apple para a tela dele sair do "chamando…". E como o aviso insiste por
     * 40 segundos, esperar por ele travaria a tela do visitante esse tempo
     * todo — justamente o tempo em que ele precisa estar vendo que a
     * chamada está tocando.
     *
     * Falhar aqui não derruba nada: a visita já está no banco e já apareceu
     * no painel de quem tem a tela aberta.
     */
    if (dados.ok === true) {
      after(async () => {
        await avisarSetor(id).catch(() => 0);
      });
    }

    return responder(dados.ok === true, dados.motivo ?? "banco_recusou");
  } catch {
    return responder(false, "sem_banco");
  }
}
