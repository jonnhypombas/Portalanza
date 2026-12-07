-- CPF e foto do visitante.
--
-- Duas exigências diferentes, resolvidas de formas diferentes:
--
-- 1. O CPF precisa ser guardado, conferido de verdade e **não aparecer para
--    quem atende**. Por isso ele não entra na tabela `visitas`: fica numa
--    tabela à parte, sem nenhuma política de leitura. Não é questão de a
--    tela não mostrar — é que ninguém consegue buscar pela API, nem o
--    funcionário logado, nem o Realtime, que só transmite `visitas`.
--    Quem precisar do CPF (a polícia, um processo) pega no painel do
--    Supabase, onde o dono da conta entra com a chave de serviço.
--
-- 2. A foto, ao contrário, existe justamente para aparecer: vai para o
--    armazenamento num balde privado, e só funcionário logado lê.
--
-- A visita passa a ser aberta por uma função, e não mais por INSERT direto:
-- é o que garante que não exista visita sem CPF válido. A política de
-- inserção aberta foi removida junto.

-- ------------------------------------------------------------------- cpf

-- Confere os dois dígitos verificadores, como a Receita calcula.
-- Pega digitação errada e número inventado; não diz se o CPF existe de
-- fato na Receita, o que exigiria consultar um serviço pago.
create or replace function public.cpf_valido(entrada text)
returns boolean
language plpgsql
immutable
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

create table if not exists public.visitas_documento (
  visita_id uuid primary key references public.visitas (id) on delete cascade,
  cpf text not null check (public.cpf_valido(cpf)),
  criado_em timestamptz not null default now()
);

comment on table public.visitas_documento is
  'CPF de quem visitou. Fica fora de `visitas` de propósito: não tem '
  'política de leitura, então nem o funcionário logado nem o Realtime '
  'conseguem buscar. Guardado só como registro de quem entrou na obra.';

alter table public.visitas_documento enable row level security;

-- Sem política de SELECT, UPDATE ou DELETE: ninguém lê nem altera pela API.
-- A gravação acontece dentro de `abrir_visita`, que é security definer, então
-- nem esta política de inserção chega a ser usada hoje — ela existe para que
-- a tabela não dependa só da função, caso alguém grave direto no futuro.
drop policy if exists visitas_documento_gravacao on public.visitas_documento;
create policy visitas_documento_gravacao on public.visitas_documento
  for insert to anon, authenticated
  with check (public.status_da_visita(visita_id) = 'chamando');

-- ---------------------------------------------------------------- selfie

alter table public.visitas
  add column if not exists tem_selfie boolean not null default false;

comment on column public.visitas.tem_selfie is
  'A foto está no balde `selfies`, em <id da visita>/selfie.jpg.';

-- --------------------------------------------------------- abrir a visita

-- Abre a visita e guarda o CPF na mesma transação. Ou as duas linhas
-- existem, ou nenhuma: não dá para tocar a portaria sem o documento.
create or replace function public.abrir_visita(
  p_id uuid,
  p_nome text,
  p_empresa text,
  p_telefone text,
  p_motivo text,
  p_setor_id text,
  p_cpf text,
  p_tem_selfie boolean default false
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.cpf_valido(p_cpf) then
    raise exception 'cpf_invalido' using errcode = '22023';
  end if;

  insert into public.visitas
    (id, nome, empresa, telefone, motivo, setor_id, status, tem_selfie)
  values (
    p_id,
    btrim(p_nome),
    nullif(btrim(coalesce(p_empresa, '')), ''),
    btrim(p_telefone),
    btrim(p_motivo),
    p_setor_id,
    'chamando',
    coalesce(p_tem_selfie, false)
  );

  insert into public.visitas_documento (visita_id, cpf)
  values (p_id, regexp_replace(p_cpf, '\D', '', 'g'));
end;
$$;

comment on function public.abrir_visita is
  'Único caminho para um visitante tocar a portaria. Exige CPF válido e '
  'grava visita e documento na mesma transação.';

revoke all on function public.abrir_visita(uuid, text, text, text, text, text, text, boolean) from public;
grant execute on function public.abrir_visita(uuid, text, text, text, text, text, text, boolean) to anon, authenticated;

-- Agora que existe a função, o INSERT direto sai: era por onde uma visita
-- conseguiria entrar sem CPF.
drop policy if exists visitas_abertura_publica on public.visitas;

-- ------------------------------------------------------------ o balde

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('selfies', 'selfies', false, 400000, array['image/jpeg'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- O caminho do arquivo é "<id da visita>/selfie.jpg". Esta função diz se
-- aquele id é mesmo de uma visita tocando agora — é o que impede alguém de
-- usar o balde como hospedagem de arquivos. O bloco de exceção existe
-- porque o caminho vem de fora e pode não ser um uuid.
create or replace function public.selfie_permitida(caminho text)
returns boolean
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  pasta text;
begin
  pasta := split_part(coalesce(caminho, ''), '/', 1);
  if pasta !~ '^[0-9a-fA-F-]{36}$' then
    return false;
  end if;
  return public.status_da_visita(pasta::uuid) = 'chamando';
exception
  when others then
    return false;
end;
$$;

revoke all on function public.selfie_permitida(text) from public;
grant execute on function public.selfie_permitida(text) to anon, authenticated;

drop policy if exists selfies_envio_do_visitante on storage.objects;
create policy selfies_envio_do_visitante on storage.objects
  for insert to anon, authenticated
  with check (
    bucket_id = 'selfies' and public.selfie_permitida(name)
  );

drop policy if exists selfies_leitura_interna on storage.objects;
create policy selfies_leitura_interna on storage.objects
  for select to authenticated
  using (bucket_id = 'selfies');
