/**
 * Camada de dados da portaria, sobre as tabelas criadas em
 * supabase/migrations/0001_portaria.sql.
 *
 * Quem protege os dados são as políticas de acesso do banco:
 * - o visitante não tem login e só consegue abrir uma chamada;
 * - para saber se foi liberado, ele consulta a função status_da_visita,
 *   que devolve apenas o status da visita dele, nunca a tabela inteira;
 * - ver a lista e decidir entrada e saída exige funcionário autenticado.
 */

import { supabase } from "./supabase";

export type StatusVisita =
  | "chamando"
  | "recusada"
  | "dentro"
  | "saiu"
  | "cancelada";

export type Visita = {
  id: string;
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
  /** Tem foto no balde `selfies`, em `<id>/selfie.jpg`. */
  tem_selfie: boolean;
};

export type Funcionario = {
  id: string;
  usuario_id: string;
  nome: string;
  setor_id: string;
  telefone: string | null;
  ativo: boolean;
};

export type NovaVisita = {
  nome: string;
  empresa: string;
  telefone: string;
  motivo: string;
  setor_id: string;
  /** Com ou sem pontuação; o banco confere os dígitos e guarda só números. */
  cpf: string;
  /** A foto recém-tirada. Vai para o armazenamento depois da visita existir. */
  selfie: Blob | null;
};

// ------------------------------------------------------------------- acesso

export async function entrar(email: string, senha: string) {
  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password: senha,
  });
  return error?.message ?? null;
}

export async function sair() {
  await supabase.auth.signOut();
}

/** Funcionário ligado ao login atual, ou null se ninguém está logado. */
export async function funcionarioAtual(): Promise<Funcionario | null> {
  const { data: sessao } = await supabase.auth.getSession();
  const usuarioId = sessao.session?.user.id;
  if (!usuarioId) return null;

  const { data, error } = await supabase
    .from("funcionarios")
    .select("*")
    .eq("usuario_id", usuarioId)
    .maybeSingle();

  if (error) return null;
  return data as Funcionario | null;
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
 * isso. O id é sorteado aqui, no aparelho, porque o visitante não tem
 * permissão para ler de volta o que gravou.
 *
 * A foto sobe depois, quando a visita já existe: é a existência dela, com
 * status `chamando`, que autoriza o envio ao armazenamento. Se a foto
 * falhar, a chamada continua — melhor tocar a portaria sem foto do que
 * deixar alguém parado no portão.
 */
export async function criarVisita(dados: NovaVisita): Promise<string | null> {
  const id = crypto.randomUUID();

  const { error } = await supabase.rpc("abrir_visita", {
    p_id: id,
    p_nome: dados.nome.trim(),
    p_empresa: dados.empresa.trim() || null,
    p_telefone: dados.telefone.trim(),
    p_motivo: dados.motivo.trim(),
    p_setor_id: dados.setor_id,
    p_cpf: dados.cpf,
    p_tem_selfie: Boolean(dados.selfie),
  });

  if (error) return null;

  // A foto sobe depois da visita existir, e esperar por ela não atrasa a
  // portaria: quem toca é a linha no banco, que o painel recebe na hora.
  // Falhando, a chamada segue assim mesmo — e quem atende vê as iniciais.
  if (dados.selfie) await enviarSelfie(id, dados.selfie);
  return id;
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

export async function autorizarEntrada(id: string, funcionarioId: string) {
  return decidir(id, {
    status: "dentro",
    autorizada_em: new Date().toISOString(),
    autorizada_por: funcionarioId,
  });
}

export async function recusarEntrada(id: string, funcionarioId: string) {
  return decidir(id, {
    status: "recusada",
    autorizada_em: new Date().toISOString(),
    autorizada_por: funcionarioId,
  });
}

/**
 * Encerra a chamada do lado de quem atendeu, quando o visitante desliga.
 *
 * É uma rede de segurança: o visitante também cancela do aparelho dele, mas
 * se aquele pedido se perder — ele fechou o navegador, saiu da área de
 * cobertura, acabou a bateria — a chamada ficaria tocando para sempre para
 * todo mundo. Quem atendeu está logado e consegue encerrar.
 */
export async function registrarDesistencia(id: string) {
  const { error } = await supabase
    .from("visitas")
    .update({ status: "cancelada" })
    .eq("id", id)
    .eq("status", "chamando");
  return error?.message ?? null;
}

export async function liberarSaida(id: string, funcionarioId: string) {
  return decidir(id, {
    status: "saiu",
    saida_em: new Date().toISOString(),
    saida_liberada_por: funcionarioId,
  });
}

async function decidir(id: string, alteracoes: Partial<Visita>) {
  const { error } = await supabase
    .from("visitas")
    .update(alteracoes)
    .eq("id", id);
  return error?.message ?? null;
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
