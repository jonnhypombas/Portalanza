-- Papel de administrador: só ele grava o cadastro e as fotos.
--
-- O que havia antes: `trabalhadores_escrita_interna` e `no_leitor_interna`
-- eram políticas FOR ALL com `true`, e `rostos_interna` a mesma coisa no
-- armazenamento. Ou seja: QUALQUER funcionário logado podia editar o
-- cadastro de qualquer trabalhador — mudar o ASO, trocar o portão liberado,
-- apagar a linha — e trocar a foto do rosto que o leitor usa para
-- reconhecer. O almoxarife, que só precisa atender o portão, podia liberar
-- a si mesmo para a obra toda.
--
-- Não existe "papel" de Postgres aqui que resolva isso: no Supabase todo
-- mundo que faz login é o mesmo papel do banco, `authenticated`. Quem
-- diferencia as pessoas é a tabela `funcionarios`. Então o papel mora numa
-- coluna dela, e as políticas perguntam por `sou_administrador()`.
--
-- QUEM É ADMINISTRADOR é dado, não estrutura: está no fim deste arquivo e
-- se muda com um UPDATE. Começa com a segurança do trabalho, que é quem
-- responde por ASO, NR-18 e NR-35 — exatamente o que esta tabela guarda.

create type public.papel_funcionario as enum ('funcionario', 'administrador');

alter table public.funcionarios
  add column papel public.papel_funcionario not null default 'funcionario';

/*
 * Quem está pedindo é administrador da própria obra?
 *
 * SECURITY DEFINER pelo mesmo motivo de `minha_obra()`: a tabela de
 * funcionários tem política por obra e a consulta se morderia a cauda.
 */
create or replace function public.sou_administrador() returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.funcionarios
     where usuario_id = auth.uid()
       and ativo
       and papel = 'administrador'
  );
$$;

/*
 * A foto em `rostos/<id do trabalhador>/...` é de alguém da minha obra?
 *
 * O balde não é dividido por pasta de obra, então quem diz a obra é a linha
 * do trabalhador. Consequência que vale saber: o trabalhador precisa existir
 * ANTES da foto subir. Cadastra, depois manda o rosto.
 */
create or replace function public.rosto_da_minha_obra(caminho text) returns boolean
  language plpgsql stable security definer set search_path = public as $$
declare
  pasta text;
begin
  pasta := split_part(coalesce(caminho, ''), '/', 1);
  if pasta !~ '^[0-9a-fA-F-]{36}$' then
    return false;
  end if;
  return exists (
    select 1 from public.trabalhadores
     where id = pasta::uuid
       and obra_id = public.minha_obra()
  );
exception
  when others then
    return false;
end;
$$;

-- ------------------------------------------------------------ trabalhadores

-- Ler continua sendo de todo mundo da obra: quem atende o portão precisa
-- saber quem é a pessoa na frente dele. Gravar é só do administrador.
drop policy trabalhadores_escrita_interna on public.trabalhadores;
create policy trabalhadores_escrita_admin on public.trabalhadores
  for all to authenticated
  using (public.sou_administrador() and obra_id = public.minha_obra())
  with check (public.sou_administrador() and obra_id = public.minha_obra());

-- --------------------------------------------------- trabalhadores_no_leitor

-- Esta tabela não tem `obra_id`: quem define a obra de uma linha é o leitor
-- em que a pessoa foi cadastrada. Daí `obra_do_leitor()`.
drop policy no_leitor_interna on public.trabalhadores_no_leitor;

create policy no_leitor_leitura on public.trabalhadores_no_leitor
  for select to authenticated
  using (public.obra_do_leitor(leitor_id) = public.minha_obra());

create policy no_leitor_escrita_admin on public.trabalhadores_no_leitor
  for all to authenticated
  using (
    public.sou_administrador()
    and public.obra_do_leitor(leitor_id) = public.minha_obra()
  )
  with check (
    public.sou_administrador()
    and public.obra_do_leitor(leitor_id) = public.minha_obra()
  );

-- --------------------------------------------------------- balde dos rostos

drop policy rostos_interna on storage.objects;
create policy rostos_admin on storage.objects
  for all to authenticated
  using (
    bucket_id = 'rostos'
    and public.sou_administrador()
    and public.rosto_da_minha_obra(name)
  )
  with check (
    bucket_id = 'rostos'
    and public.sou_administrador()
    and public.rosto_da_minha_obra(name)
  );

-- ------------------------------------------------------- o primeiro admin

-- Dado, não estrutura. Pelo e-mail e não pelo id porque id de usuário é
-- sorteado: escrever um aqui deixaria o arquivo preso a este banco. Se o
-- e-mail não existir, nenhuma linha muda e a obra fica sem administrador —
-- aí ninguém grava cadastro até alguém receber o papel.
update public.funcionarios f
   set papel = 'administrador'
 where f.usuario_id = (select u.id from auth.users u where u.email = 'marcos@obra.com');
