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
export async function criarVisita(dados: NovaVisita): Promise<string | null> {
  const id = crypto.randomUUID();

  const { error } = await supabase.from("visitas").insert({
    id,
    nome: dados.nome.trim(),
    empresa: dados.empresa.trim() || null,
    telefone: dados.telefone.trim(),
    motivo: dados.motivo.trim(),
    setor_id: dados.setor_id,
  });

  if (error) return null;
  return id;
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
