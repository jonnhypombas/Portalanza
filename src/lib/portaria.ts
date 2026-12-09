/**
 * Camada de dados da portaria, sobre as tabelas criadas em
 * supabase/migrations/0001_portaria.sql.
 *
 * Quem protege os dados são as políticas de acesso do banco:
 * - o visitante não tem login e só consegue abrir uma chamada;
 * - para saber se foi liberado, ele consulta a função status_da_visita,
 *   que devolve apenas o status da visita dele, nunca a tabela inteira;
 * - ver a lista exige funcionário autenticado, e ele só vê a própria obra;
 * - decidir entrada e saída exige funcionário autenticado DO SETOR da
 *   visita, e passa por `decidir_visita` — não existe mais UPDATE direto na
 *   tabela. Ver a migração 0011.
 *
 * Nenhuma função daqui manda o id de quem está decidindo. Quem descobre
 * isso é o banco, pelo login (`auth.uid()`). Enquanto o navegador mandava,
 * dava para assinar a liberação com o nome de outra pessoa.
 */

import { soltarAssinaturaAoSair } from "./avisos";
import { supabase } from "./supabase";

export type StatusVisita =
  | "chamando"
  | "recusada"
  | "dentro"
  | "saiu"
  | "cancelada";

export type Visita = {
  id: string;
  obra_id: string;
  nome: string;
  empresa: string | null;
  telefone: string;
  motivo: string;
  setor_id: string;
  status: StatusVisita;
  criada_em: string;
  autorizada_em: string | null;
  autorizada_por: string | null;
  saida_em: string | null;
  saida_liberada_por: string | null;
  /**
   * A saída foi do fim do dia, não de alguém que liberou.
   *
   * Existe para o registro não mentir: `saida_liberada_por` nulo com isto
   * ligado quer dizer "ninguém liberou, o sistema fechou o dia às 23:50".
   * Ver `fechar_o_dia` na migração 0013.
   */
  saida_automatica: boolean;
  /** Tem foto no balde `selfies`, em `<id>/selfie.jpg`. */
  tem_selfie: boolean;
};

/** Quem pode gravar o cadastro de trabalhadores e as fotos dos rostos. */
export type Papel = "funcionario" | "administrador";

export type Funcionario = {
  id: string;
  usuario_id: string;
  obra_id: string;
  nome: string;
  setor_id: string;
  telefone: string | null;
  ativo: boolean;
  papel: Papel;
};

export type NovaVisita = {
  /** O código da obra, lido do QR do portão. Ver src/lib/obra.ts. */
  obra: string;
  nome: string;
  empresa: string;
  telefone: string;
  motivo: string;
  setor_id: string;
  /** Com ou sem pontuação; o banco confere os dígitos e guarda só números. */
  cpf: string;
  /** A foto recém-tirada. Vai para o armazenamento depois da visita existir. */
  selfie: Blob | null;
  /** A ficha do Cloudflare Turnstile, ou "" quando não houver. */
  turnstile: string;
};

/** Por que o banco (ou a rota) recusou abrir a chamada. */
export type MotivoRecusa =
  | "obra_desconhecida"
  | "cpf_invalido"
  | "telefone_invalido"
  | "muitas_do_telefone"
  | "muitas_da_obra"
  | "turnstile_recusou"
  | "falhou";

export type Chamada =
  | { ok: true; id: string }
  | { ok: false; motivo: MotivoRecusa };

/** O que dizer à pessoa que está no portão, em cada recusa. */
export function recadoDaRecusa(motivo: MotivoRecusa): string {
  switch (motivo) {
    case "obra_desconhecida":
      return "Este endereço não está ligado a nenhuma obra. Leia o QR colado no portão.";
    case "cpf_invalido":
      return "Esse CPF não existe. Confira os números e tente de novo.";
    case "telefone_invalido":
      return "Escreva o telefone com DDD, só números ou com a pontuação — 10 ou 11 dígitos.";
    case "muitas_do_telefone":
      return "Este telefone já chamou várias vezes na última hora. Espere um pouco ou use o telefone fixado no portão.";
    case "muitas_da_obra":
      return "A portaria está recebendo chamadas demais agora. Espere um pouco ou use o telefone fixado no portão.";
    case "turnstile_recusou":
      return "A verificação de segurança não passou. Tente de novo.";
    default:
      return "Não foi possível chamar agora. Tente novamente.";
  }
}

// ------------------------------------------------------------------- acesso

export async function entrar(email: string, senha: string) {
  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password: senha,
  });
  return error?.message ?? null;
}

export async function sair() {
  // Primeiro solta a assinatura dos avisos, que precisa do login para ser
  // apagada; depois sai. Na ordem inversa a linha ficaria no banco mandando
  // chamada para um celular de onde a pessoa já saiu.
  await soltarAssinaturaAoSair();
  await supabase.auth.signOut();
}

/**
 * Tem alguém logado neste aparelho? Pergunta só ao próprio aparelho.
 *
 * `getSession` lê o que está guardado no navegador e não consulta a
 * internet — é o que permite esta resposta sair na hora, e sair igual no
 * meio da obra sem sinal.
 */
export async function temSessao(): Promise<boolean> {
  const { data } = await supabase.auth.getSession();
  return Boolean(data.session);
}

/**
 * O que o painel precisa saber ao abrir.
 *
 * ISTO ERA UM `Funcionario | null`, E O NULL ERA UM BUG. Null queria dizer
 * ao mesmo tempo "ninguém está logado" e "o banco não respondeu", e o
 * painel tratava os dois do mesmo jeito: mandava para a tela de entrar. Na
 * obra, onde o 4G cai no subsolo, isso aparecia como "o aplicativo me
 * desloga sozinho" — e não deslogava nada: a sessão estava guardada no
 * celular, só a consulta tinha falhado. Agora cada caso tem um nome, e só
 * `sem-login` manda alguém digitar senha de novo.
 */
export type Sessao =
  | { estado: "sem-login" }
  | { estado: "sem-resposta" }
  | { estado: "sem-funcionario" }
  | { estado: "ok"; funcionario: Funcionario };

export async function sessaoAtual(): Promise<Sessao> {
  const { data: sessao } = await supabase.auth.getSession();
  const usuarioId = sessao.session?.user.id;
  if (!usuarioId) return { estado: "sem-login" };

  const { data, error } = await supabase
    .from("funcionarios")
    .select("*")
    .eq("usuario_id", usuarioId)
    .maybeSingle();

  if (error) return { estado: "sem-resposta" };
  if (!data) return { estado: "sem-funcionario" };
  return { estado: "ok", funcionario: data as Funcionario };
}

// ------------------------------------------------------------------ visitas

/**
 * Chamada aberta pelo visitante na portaria. Devolve o id da visita.
 *
 * O id é sorteado aqui no aparelho de propósito: o visitante não tem
 * permissão de leitura na tabela, então não daria para pedir o registro
 * de volta ao banco depois de gravar.
 */
/**
 * Abre a visita.
 *
 * Passa por `abrir_visita`, e não por um INSERT: é a função que grava a
 * visita e o CPF na mesma transação, de modo que não exista visita sem
 * documento. O INSERT direto foi fechado na migração 0005 justamente por
 * isso, e na 0009 o visitante perdeu até a permissão de encostar na tabela.
 * O id é sorteado aqui, no aparelho, porque o visitante não tem permissão
 * para ler de volta o que gravou.
 *
 * E passa por /api/chamar, e não direto pelo banco, por um motivo só: o
 * desafio do Turnstile precisa ser conferido no servidor, com a chave
 * secreta. A rota confere e repassa. Ela não é a barreira — quem recusa de
 * verdade é o banco, que confere o código da obra e os limites por hora.
 *
 * A foto sobe depois, quando a visita já existe: é a existência dela, com
 * status `chamando`, que autoriza o envio ao armazenamento. Se a foto
 * falhar, a chamada continua — melhor tocar a portaria sem foto do que
 * deixar alguém parado no portão.
 */
export async function criarVisita(dados: NovaVisita): Promise<Chamada> {
  const id = crypto.randomUUID();

  let resposta: Response;
  try {
    resposta = await fetch("/api/chamar", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id,
        obra: dados.obra,
        nome: dados.nome.trim(),
        empresa: dados.empresa.trim() || null,
        telefone: dados.telefone.trim(),
        motivo: dados.motivo.trim(),
        setor_id: dados.setor_id,
        cpf: dados.cpf,
        tem_selfie: Boolean(dados.selfie),
        turnstile: dados.turnstile,
      }),
    });
  } catch {
    return { ok: false, motivo: "falhou" };
  }

  const corpo = (await resposta.json().catch(() => null)) as {
    ok?: boolean;
    motivo?: string;
  } | null;

  if (!corpo?.ok) {
    return { ok: false, motivo: (corpo?.motivo as MotivoRecusa) ?? "falhou" };
  }

  // A foto sobe depois da visita existir, e esperar por ela não atrasa a
  // portaria: quem toca é a linha no banco, que o painel recebe na hora.
  // Falhando, a chamada segue assim mesmo — e quem atende vê as iniciais.
  if (dados.selfie) await enviarSelfie(id, dados.selfie);
  return { ok: true, id };
}

/**
 * Sobe a foto para `<id da visita>/selfie.jpg`.
 *
 * Sem `upsert`: ele faz o armazenamento exigir permissão de alteração, que
 * o visitante não tem e não deve ter — com ela, daria para trocar a foto de
 * uma visita já aberta. Como cada visita tem um id sorteado, o caminho
 * nunca se repete e substituir não faz falta.
 */
export async function enviarSelfie(id: string, foto: Blob) {
  const { error } = await supabase.storage
    .from("selfies")
    .upload(`${id}/selfie.jpg`, foto, { contentType: "image/jpeg" });
  return error?.message ?? null;
}

/**
 * Endereço temporário para mostrar a foto no painel.
 *
 * O balde é privado: só funcionário logado lê, e mesmo ele precisa de um
 * endereço assinado, que vence sozinho. Devolve null quando a visita não
 * tem foto ou quando ela ainda não terminou de subir.
 */
export async function urlDaSelfie(id: string): Promise<string | null> {
  const { data, error } = await supabase.storage
    .from("selfies")
    .createSignedUrl(`${id}/selfie.jpg`, 3600);
  if (error) return null;
  return data?.signedUrl ?? null;
}

/**
 * Esta obra aceita chamada sem o código do QR?
 *
 * Quem decide é o banco, na coluna `obras.exige_codigo` (migração 0019), e
 * não o site: assim ligar e desligar é um UPDATE, sem publicação nova, e o
 * código da obra continua só no banco em vez de ir para o HTML.
 *
 * Devolve o nome da obra, nunca o código. A tela só precisa saber se pode
 * mostrar os setores.
 */
export async function obraAberta(): Promise<string | null> {
  const { data, error } = await supabase.rpc("obra_aberta");
  if (error) return null;
  const resposta = data as { ok?: boolean; nome?: string } | null;
  return resposta?.ok ? (resposta.nome ?? "") : null;
}

/** O visitante acompanha apenas a própria visita, pelo id que recebeu. */
export async function statusDaVisita(id: string): Promise<StatusVisita | null> {
  const { data, error } = await supabase.rpc("status_da_visita", { p_id: id });
  if (error) return null;
  return (data as StatusVisita | null) ?? null;
}

/**
 * O visitante desiste da chamada. É a única alteração que ele pode fazer
 * no banco, e só funciona enquanto a visita está em "chamando".
 *
 * Vai pela função cancelar_visita pelo mesmo motivo que a consulta de
 * status: sem política de leitura, um UPDATE direto não acha a linha.
 */
export async function cancelarVisita(id: string) {
  const { error } = await supabase.rpc("cancelar_visita", { p_id: id });
  return error?.message ?? null;
}

export async function listarVisitas(): Promise<Visita[]> {
  const { data, error } = await supabase
    .from("visitas")
    .select("*")
    .order("criada_em", { ascending: false })
    .limit(200);

  if (error) return [];
  return (data ?? []) as Visita[];
}

/**
 * As quatro decisões que um funcionário toma sobre uma visita.
 *
 * `desistencia` não é decisão sobre entrar: é encerrar a chamada do lado de
 * quem atendeu, quando o visitante desliga. É uma rede de segurança — o
 * visitante também cancela do aparelho dele, mas se aquele pedido se perder
 * (fechou o navegador, saiu da cobertura, acabou a bateria) a chamada
 * ficaria tocando para sempre para todo mundo.
 */
export type Decisao = "liberar" | "recusar" | "saida" | "desistencia";

export type Resultado = { ok: boolean; motivo: string; setor?: string };

/**
 * Libera, recusa, encerra ou libera a saída.
 *
 * Note o que NÃO vai nos parâmetros: o id do funcionário. Quem descobre
 * quem está decidindo é o banco, pelo login. E note o que o banco confere e
 * esta camada não tem como burlar: a visita tem de ser da mesma obra e do
 * MESMO SETOR de quem decide, e o status atual tem de permitir a decisão.
 * Ver a migração 0011.
 */
export async function decidirVisita(
  id: string,
  decisao: Decisao,
): Promise<Resultado> {
  const { data, error } = await supabase.rpc("decidir_visita", {
    p_id: id,
    p_decisao: decisao,
  });
  if (error) return { ok: false, motivo: "falhou" };
  return (data as Resultado | null) ?? { ok: false, motivo: "falhou" };
}

/** O que mostrar no painel quando a decisão não passou. */
export function recadoDaDecisao(resultado: Resultado): string {
  switch (resultado.motivo) {
    case "outro_setor":
      return "Esta visita é de outro setor. Quem chamou tem de decidir.";
    case "outra_obra":
      return "Esta visita é de outra obra.";
    case "status_nao_permite":
      return "Esta visita já foi decidida.";
    case "sem_funcionario":
      return "Seu login não está ligado a nenhum funcionário ativo.";
    case "nao_encontrada":
      return "Esta visita não existe mais.";
    default:
      return "Não foi possível registrar agora. Tente de novo.";
  }
}

/** Avisa a cada mudança na tabela de visitas, para o painel se atualizar. */
export function assinarVisitas(aoMudar: () => void): () => void {
  const canal = supabase
    .channel("visitas-portaria")
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "visitas" },
      aoMudar,
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(canal);
  };
}

// ----------------------------------------------------------------- formatos

export function horaCurta(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}
