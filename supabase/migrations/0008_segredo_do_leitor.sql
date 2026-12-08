-- Troca o jeito de esconder o segredo dos leitores, e fecha o search_path
-- de `cpf_valido`.
--
-- 1. O SEGREDO DO LEITOR
--
-- A migração 0006 escondia a coluna `segredo` com uma visão
-- (`leitores_do_painel`) que roda com os direitos de quem a criou. Funciona,
-- mas protege por um caminho que só se entende depois de raciocinar sobre
-- dono de visão e RLS — e o verificador do Supabase marca isso como erro,
-- com razão: uma visão assim fura o RLS da tabela de baixo.
--
-- O jeito melhor é não depender disso: o Postgres sabe recusar UMA COLUNA.
-- Com permissão de leitura dada coluna por coluna, `segredo` simplesmente
-- não sai da tabela, para ninguém, por nenhuma consulta. Não é uma camada
-- que alguém possa contornar escrevendo a consulta de outro jeito, e não é
-- algo que se quebre sem perceber numa alteração futura: quem tentar ler a
-- coluna leva um erro de permissão na cara.
--
-- Quem precisa do segredo inteiro é só `decidir_acesso`, que é
-- `security definer` e por isso lê a tabela toda.
--
-- 2. O `search_path` DE `cpf_valido`
--
-- A função é pura (expressão regular e aritmética), mas estava sem
-- `search_path` fixo. Uma função usada dentro de uma restrição de CHECK é
-- executada com o `search_path` de quem grava, e isso é uma brecha boba de
-- deixar aberta. `pg_catalog` basta: é de lá que vêm `regexp_replace`,
-- `substr` e `length`.

-- ------------------------------------------------- 1. o segredo do leitor

-- Primeiro a política: sem ela, RLS ligado e nenhuma política significa
-- "ninguém lê", e as permissões de coluna não teriam efeito nenhum.
drop policy if exists leitores_leitura_interna on public.leitores;
create policy leitores_leitura_interna on public.leitores
  for select to authenticated using (true);

-- Agora as permissões, coluna por coluna. `segredo` fica de fora, e é esse
-- o ponto todo desta migração.
revoke all on public.leitores from anon, authenticated;
grant select (id, nome, portao, sentido, device_id, ativo, acao_liberar,
              parametros_liberar, criado_em)
  on public.leitores to authenticated;

comment on column public.leitores.segredo is
  'O segredo que o aparelho manda no endereço do pedido. NINGUÉM tem '
  'permissão de ler esta coluna pela API — nem funcionário logado. Quem a '
  'lê é `decidir_acesso`, que é security definer. Para cadastrar um leitor '
  'novo, use o painel do Supabase com a chave de serviço.';

-- A visão continua, agora como simples conveniência: roda com os direitos
-- de quem consulta, então obedece ao RLS e às permissões de coluna acima.
-- Se alguém puser `segredo` aqui dentro, a consulta passa a dar erro de
-- permissão em vez de vazar o valor.
drop view if exists public.leitores_do_painel;
create view public.leitores_do_painel
with (security_invoker = true)
as
select id, nome, portao, sentido, device_id, ativo, criado_em
from public.leitores;

comment on view public.leitores_do_painel is
  'Os leitores como o painel os vê. Obedece ao RLS de quem consulta; o '
  'segredo não aparece porque a permissão de leitura daquela coluna não '
  'foi dada a ninguém.';

revoke all on public.leitores_do_painel from anon, authenticated;
grant select on public.leitores_do_painel to authenticated;

-- ------------------------------------------- 2. o search_path de cpf_valido

create or replace function public.cpf_valido(entrada text)
returns boolean
language plpgsql
immutable
set search_path = pg_catalog
as $$
declare
  numeros text;
  soma int;
  resto int;
  i int;
begin
  if entrada is null then
    return false;
  end if;

  numeros := regexp_replace(entrada, '\D', '', 'g');

  if length(numeros) <> 11 then
    return false;
  end if;

  -- 000.000.000-00, 111.111.111-11 e os outros repetidos passam na conta
  -- mas não são CPFs de ninguém.
  if numeros ~ '^(\d)\1{10}$' then
    return false;
  end if;

  -- primeiro dígito: os 9 primeiros números, com pesos de 10 a 2
  soma := 0;
  for i in 1..9 loop
    soma := soma + substr(numeros, i, 1)::int * (11 - i);
  end loop;
  resto := (soma * 10) % 11;
  if (case when resto = 10 then 0 else resto end) <> substr(numeros, 10, 1)::int then
    return false;
  end if;

  -- segundo dígito: os 10 primeiros, com pesos de 11 a 2
  soma := 0;
  for i in 1..10 loop
    soma := soma + substr(numeros, i, 1)::int * (12 - i);
  end loop;
  resto := (soma * 10) % 11;
  return (case when resto = 10 then 0 else resto end) = substr(numeros, 11, 1)::int;
end;
$$;

comment on function public.cpf_valido(text) is
  'Confere os dígitos verificadores de um CPF. Aceita com ou sem pontuação.';
