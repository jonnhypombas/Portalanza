-- Uma obra por canteiro, e `obra_id` em tudo.
--
-- Até aqui o banco era de uma obra só, e qualquer funcionário logado via
-- tudo: as visitas de todos os setores, o cadastro de trabalhadores, os
-- leitores, as passagens. Com duas obras no mesmo banco isso vira vazamento
-- — o almoxarife de um canteiro lendo o cadastro do outro. Daí `obra_id` nas
-- cinco tabelas e as políticas comparando com a obra de quem pediu.
--
-- O `codigo` da obra é o que vai no QR colado no portão. NÃO é senha: está
-- impresso num cartaz e qualquer um que passe pelo portão consegue ler. O
-- que ele resolve é outra coisa — hoje /visitante aberto de casa toca a
-- portaria; com o código, é preciso ter estado no portão. Por isso ele fica
-- fora das colunas liberadas para o navegador, do mesmo jeito que o
-- `segredo` dos leitores na 0008.
--
-- A ORDEM DESTE ARQUIVO IMPORTA. Função `language sql` é conferida na hora
-- de criar, não na hora de rodar: `minha_obra()` criada antes da coluna
-- `funcionarios.obra_id` existir derruba a migração inteira com
-- "column obra_id does not exist" — já aconteceu na primeira tentativa.
-- Então: tabela, depois `obra_padrao()` (que só lê `obras`), depois as
-- colunas, e só então as funções que leem essas colunas.

create table public.obras (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  codigo text not null unique check (codigo ~ '^[a-z0-9]{6,32}$'),
  ativa boolean not null default true,
  criada_em timestamptz not null default now()
);

alter table public.obras enable row level security;

-- A obra que já existe, para as linhas de hoje terem onde se encaixar.
insert into public.obras (nome, codigo)
values ('Obra principal', lower(encode(extensions.gen_random_bytes(6), 'hex')));

/*
 * A obra usada como padrão ao cadastrar à mão no painel do Supabase,
 * enquanto existe só uma. Quando houver duas, "a mais antiga" deixa de ser
 * a resposta certa e o campo precisa ser preenchido de propósito — é o
 * momento de tirar os `default` lá embaixo.
 */
create or replace function public.obra_padrao() returns uuid
  language sql stable security definer set search_path = public as $$
  select id from public.obras where ativa order by criada_em limit 1;
$$;

-- ----------------------------------------------------------------- colunas

alter table public.visitas       add column obra_id uuid references public.obras(id);
alter table public.funcionarios  add column obra_id uuid references public.obras(id);
alter table public.trabalhadores add column obra_id uuid references public.obras(id);
alter table public.leitores      add column obra_id uuid references public.obras(id);
alter table public.passagens     add column obra_id uuid references public.obras(id);

update public.visitas       set obra_id = public.obra_padrao() where obra_id is null;
update public.funcionarios  set obra_id = public.obra_padrao() where obra_id is null;
update public.trabalhadores set obra_id = public.obra_padrao() where obra_id is null;
update public.leitores      set obra_id = public.obra_padrao() where obra_id is null;
update public.passagens     set obra_id = public.obra_padrao() where obra_id is null;

alter table public.visitas       alter column obra_id set not null;
alter table public.funcionarios  alter column obra_id set not null;
alter table public.trabalhadores alter column obra_id set not null;
alter table public.leitores      alter column obra_id set not null;
alter table public.passagens     alter column obra_id set not null;

-- Nas três tabelas cadastradas à mão, o padrão evita o erro bobo de
-- esquecer a coluna. Em `visitas` e `passagens` não há padrão de propósito:
-- quem grava ali é função, e função que não soube a obra deve falhar, não
-- chutar.
alter table public.funcionarios  alter column obra_id set default public.obra_padrao();
alter table public.trabalhadores alter column obra_id set default public.obra_padrao();
alter table public.leitores      alter column obra_id set default public.obra_padrao();

create index visitas_obra_idx on public.visitas (obra_id, criada_em desc);
create index passagens_obra_idx on public.passagens (obra_id, ordem desc);
create index if not exists funcionarios_usuario_idx on public.funcionarios (usuario_id);

-- ------------------------------------------------------------- quem é quem

/*
 * A obra de quem está pedindo.
 *
 * SECURITY DEFINER porque a própria tabela de funcionários passa a ter
 * política por obra: lida como o usuário, a consulta se morderia a cauda.
 * STABLE para o planejador chamar uma vez por consulta, e não por linha.
 */
create or replace function public.minha_obra() returns uuid
  language sql stable security definer set search_path = public as $$
  select obra_id from public.funcionarios
   where usuario_id = auth.uid() and ativo
   limit 1;
$$;

/*
 * A obra de um leitor, para as políticas de `trabalhadores_no_leitor`, que
 * não tem `obra_id` própria: quem define a obra ali é o leitor.
 */
create or replace function public.obra_do_leitor(p_leitor uuid) returns uuid
  language sql stable security definer set search_path = public as $$
  select obra_id from public.leitores where id = p_leitor;
$$;

-- ---------------------------------------------------------------- políticas

create policy obras_leitura_interna on public.obras
  for select to authenticated
  using (id = public.minha_obra());

drop policy funcionarios_leitura on public.funcionarios;
create policy funcionarios_leitura on public.funcionarios
  for select to authenticated
  using (obra_id = public.minha_obra());

drop policy visitas_leitura_interna on public.visitas;
create policy visitas_leitura_interna on public.visitas
  for select to authenticated
  using (obra_id = public.minha_obra());

drop policy trabalhadores_leitura_interna on public.trabalhadores;
create policy trabalhadores_leitura_interna on public.trabalhadores
  for select to authenticated
  using (obra_id = public.minha_obra());

drop policy leitores_leitura_interna on public.leitores;
create policy leitores_leitura_interna on public.leitores
  for select to authenticated
  using (obra_id = public.minha_obra());

drop policy passagens_leitura_interna on public.passagens;
create policy passagens_leitura_interna on public.passagens
  for select to authenticated
  using (obra_id = public.minha_obra());

-- --------------------------------------------------------------- permissões

/*
 * Aqui não se mexe em política: se mexe em permissão, que é a camada de
 * baixo. O padrão do Supabase dá INSERT, UPDATE, DELETE e TRUNCATE em tudo
 * para `anon` e para `authenticated`, e o que segurava era apenas a
 * ausência de política. Duas coisas erradas nisso:
 *
 * - TRUNCATE não passa por política nenhuma. Quem tem a permissão limpa a
 *   tabela inteira, RLS ligada ou não. Ninguém aqui precisa dela.
 * - o visitante (`anon`) não encosta mais em tabela alguma. Tudo o que ele
 *   faz é função SECURITY DEFINER, como está escrito no CLAUDE.md. Agora,
 *   além de não ter política, ele não tem permissão.
 */
revoke all on public.visitas                 from anon;
revoke all on public.visitas_documento       from anon, authenticated;
revoke all on public.funcionarios            from anon, authenticated;
revoke all on public.trabalhadores           from anon, authenticated;
revoke all on public.trabalhadores_no_leitor from anon, authenticated;
revoke all on public.passagens               from anon, authenticated;
revoke all on public.trabalhadores_dentro    from anon, authenticated;

-- O CPF fica sem permissão para ninguém: só as funções SECURITY DEFINER
-- chegam nele. Era o combinado desde a 0005 ("fica só no registro da obra,
-- quem você está chamando não vê") e agora é também o que o banco impõe.

grant select on public.funcionarios to authenticated;
grant select on public.passagens to authenticated;
grant select on public.trabalhadores_dentro to authenticated;
grant select, insert, update, delete on public.trabalhadores to authenticated;
grant select, insert, update, delete on public.trabalhadores_no_leitor to authenticated;
grant select (id, nome, ativa, criada_em) on public.obras to authenticated;

-- A política morta que sobrou da 0005. O CPF passou a ser gravado dentro de
-- `abrir_visita`, na mesma transação da visita, e esta política nunca mais
-- foi usada por ninguém. Enquanto existia, dava para pregar um CPF qualquer
-- numa visita aberta — bastava a visita estar em "chamando".
drop policy if exists visitas_documento_gravacao on public.visitas_documento;
