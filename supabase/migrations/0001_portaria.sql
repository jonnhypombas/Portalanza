-- Portalanza — controle de entrada e saída da obra
-- Aplicar no projeto Supabase do Portalanza.

-- ---------------------------------------------------------------- funcionários
create table if not exists public.funcionarios (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid unique references auth.users (id) on delete cascade,
  nome text not null,
  setor_id text not null,
  telefone text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

comment on table public.funcionarios is
  'Pessoas da obra que recebem chamadas de visitantes e autorizam entradas.';

-- ------------------------------------------------------------------- visitas
do $$
begin
  if not exists (select 1 from pg_type where typname = 'status_visita') then
    create type public.status_visita as enum ('chamando', 'recusada', 'dentro', 'saiu');
  end if;
end
$$;

create table if not exists public.visitas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 2 and 120),
  empresa text check (length(empresa) <= 120),
  telefone text not null check (length(trim(telefone)) between 8 and 30),
  motivo text not null check (length(trim(motivo)) between 3 and 500),
  setor_id text not null,
  status public.status_visita not null default 'chamando',
  criada_em timestamptz not null default now(),
  autorizada_em timestamptz,
  autorizada_por uuid references public.funcionarios (id),
  saida_em timestamptz,
  saida_liberada_por uuid references public.funcionarios (id)
);

comment on table public.visitas is
  'Uma linha por visitante que chamou alguém na portaria. Entrada e saída ficam registradas.';

create index if not exists visitas_status_idx on public.visitas (status);
create index if not exists visitas_setor_status_idx on public.visitas (setor_id, status);
create index if not exists visitas_criada_em_idx on public.visitas (criada_em desc);

-- -------------------------------------------------------------------- acesso
alter table public.funcionarios enable row level security;
alter table public.visitas enable row level security;

-- Funcionário autenticado enxerga o quadro de funcionários.
drop policy if exists funcionarios_leitura on public.funcionarios;
create policy funcionarios_leitura on public.funcionarios
  for select to authenticated using (true);

-- O visitante não tem login: pode apenas abrir uma chamada, nunca
-- se autorizar. O CHECK impede que ele crie a visita já liberada.
drop policy if exists visitas_abertura_publica on public.visitas;
create policy visitas_abertura_publica on public.visitas
  for insert to anon, authenticated
  with check (
    status = 'chamando'
    and autorizada_em is null
    and autorizada_por is null
    and saida_em is null
    and saida_liberada_por is null
  );

-- Funcionário autenticado vê e decide todas as visitas.
drop policy if exists visitas_leitura_interna on public.visitas;
create policy visitas_leitura_interna on public.visitas
  for select to authenticated using (true);

drop policy if exists visitas_decisao_interna on public.visitas;
create policy visitas_decisao_interna on public.visitas
  for update to authenticated using (true) with check (true);

-- O visitante acompanha só a própria visita, pelo id que recebeu,
-- sem que a tabela fique legível para quem não tem login.
--
-- O verificador do Supabase aponta esta função como aviso, por ser
-- SECURITY DEFINER aberta a quem não tem login. É proposital: é o que
-- permite ao visitante saber se foi liberado sem dar a ele acesso à
-- tabela. Devolve apenas o status, nenhum dado pessoal, e o id é um
-- UUID sorteado no aparelho dele, inviável de adivinhar.
create or replace function public.status_da_visita(p_id uuid)
returns public.status_visita
language sql
security definer
stable
set search_path = public
as $$
  select status from public.visitas where id = p_id;
$$;

revoke all on function public.status_da_visita(uuid) from public;
grant execute on function public.status_da_visita(uuid) to anon, authenticated;

-- ------------------------------------------------------------------ realtime
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.visitas;
  end if;
exception
  when duplicate_object then null;
end
$$;
