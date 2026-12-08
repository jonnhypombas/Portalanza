-- Liberação por reconhecimento facial nos portões.
--
-- O desenho é o "Modo Pro" da Control iD: o leitor no portão reconhece o
-- rosto com a câmera dele e **pergunta ao Portalanza** se libera. Quem
-- decide é aqui. Ver RECONHECIMENTO-FACIAL.md na raiz do projeto.
--
-- Por que a decisão vale a pena estar no servidor: nenhum terminal sabe as
-- regras da obra. Aqui dá para barrar ASO vencido, treinamento vencido,
-- empreiteira sem liberação, fora de horário e quem já está dentro — e
-- mandar o motivo para aparecer na tela do próprio leitor.
--
-- ATENÇÃO AO NOME: a tabela é `trabalhadores`, não `funcionarios`.
-- `funcionarios` já existe desde a migração 0001 e significa outra coisa:
-- as cinco pessoas que ATENDEM a chamada do visitante, cada uma com login e
-- setor. Quem passa na catraca é outra população — o pessoal da obra e das
-- empreiteiras, que não tem login nenhum. Juntar as duas numa tabela só
-- misturaria "quem recebe visita" com "quem bate o rosto no portão", e a
-- primeira tentativa desta migração quebrou exatamente aí.
--
-- Tudo acontece dentro de `decidir_acesso`, que é security definer: o leitor
-- se autentica com um segredo e não tem permissão de ler nada por conta
-- própria. Um leitor é um aparelho preso num poste, do lado de fora: se
-- alguém abrir a caixa e tirar o segredo, o que ele consegue é perguntar se
-- um código pode entrar. Não consegue listar ninguém, nem CPF, nem foto.

-- --------------------------------------------------------------- leitores

create table if not exists public.leitores (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  portao text not null,
  -- 'entrada' ou 'saida'. Catraca costuma ter um leitor de cada lado, e é
  -- isso que deixa o Portalanza saber quem está dentro da obra.
  sentido text not null check (sentido in ('entrada', 'saida')),
  -- O segredo que o aparelho manda junto do pedido. É o que distingue o
  -- leitor da obra de qualquer um na internet achando a rota.
  segredo text not null unique check (length(segredo) >= 24),
  -- O `device_id` que o próprio aparelho informa. Fica preso ao primeiro que
  -- aparecer, e depois serve para conferir que o segredo não foi copiado
  -- para outro equipamento.
  device_id text,
  ativo boolean not null default true,
  -- A ação de hardware que libera a passagem. No iDFace é `sec_box`, e o
  -- número do módulo muda de instalação para instalação — por isso fica
  -- configurável aqui, e não escrito no código.
  acao_liberar text not null default 'sec_box',
  parametros_liberar text not null default 'id=65793, reason=1',
  criado_em timestamptz not null default now()
);

comment on table public.leitores is
  'Os leitores faciais instalados nos portões. Um por sentido de passagem.';

alter table public.leitores enable row level security;

-- Nenhuma política: a tabela guarda o segredo dos leitores e não é lida pela
-- aplicação. O painel lê a visão `leitores_do_painel`, que não tem a coluna.
-- Leitor novo é cadastrado no painel do Supabase, pelo dono da conta, na
-- hora de instalar o aparelho — é quando o segredo é gerado.

-- ----------------------------------------------------------- trabalhadores

create table if not exists public.trabalhadores (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(btrim(nome)) >= 3),
  cpf text not null unique check (public.cpf_valido(cpf)),
  empresa text,
  funcao text,
  matricula text,
  -- A foto fica no balde `rostos`, em <id>/rosto.jpg. É ela que o Portalanza
  -- empurra para os leitores.
  tem_foto boolean not null default false,
  ativo boolean not null default true,
  -- Vencimentos. Nulo significa "não se aplica a esta pessoa". Com data, o
  -- dia do vencimento ainda vale; o seguinte, não.
  aso_vence_em date,
  nr18_vence_em date,
  nr35_vence_em date,
  -- Em quais portões pode passar. Nulo ou vazio significa todos.
  portoes text[],
  -- Faixa de horário permitida, no horário de Brasília. Nulo = qualquer hora.
  horario_de time,
  horario_ate time,
  observacao text,
  criado_em timestamptz not null default now()
);

comment on table public.trabalhadores is
  'Quem passa nos portões pelo reconhecimento facial: pessoal da obra e das '
  'empreiteiras. Não confundir com `funcionarios`, que são os cinco com '
  'login que atendem a chamada do visitante.';

comment on column public.trabalhadores.portoes is
  'Portões permitidos, pelo nome em leitores.portao. Nulo = todos.';

alter table public.trabalhadores enable row level security;

drop policy if exists trabalhadores_leitura_interna on public.trabalhadores;
create policy trabalhadores_leitura_interna on public.trabalhadores
  for select to authenticated using (true);

drop policy if exists trabalhadores_escrita_interna on public.trabalhadores;
create policy trabalhadores_escrita_interna on public.trabalhadores
  for all to authenticated using (true) with check (true);

-- Esta tabela NÃO entra na publicação do Realtime. O motivo é o mesmo do
-- CPF do visitante: o Realtime transmite a linha inteira, e aqui tem CPF.

-- ------------------------------------------- o código de cada um no leitor

-- O leitor identifica o rosto e manda um número, que é o id do usuário
-- dentro daquele aparelho. Esse número é atribuído pelo próprio equipamento
-- no cadastro, e nada garante que a mesma pessoa receba o mesmo número nos
-- dois portões. Então a correspondência fica guardada, por leitor.
--
-- Se na prática der para escolher o número no cadastro, isto vira uma
-- coluna só em `trabalhadores` e esta tabela sai. Fica assim até ter um
-- aparelho na mão para confirmar.
create table if not exists public.trabalhadores_no_leitor (
  leitor_id uuid not null references public.leitores (id) on delete cascade,
  trabalhador_id uuid not null references public.trabalhadores (id) on delete cascade,
  codigo bigint not null,
  enviado_em timestamptz not null default now(),
  primary key (leitor_id, trabalhador_id),
  unique (leitor_id, codigo)
);

comment on table public.trabalhadores_no_leitor is
  'Qual número cada trabalhador recebeu dentro de cada leitor facial.';

alter table public.trabalhadores_no_leitor enable row level security;

drop policy if exists no_leitor_interna on public.trabalhadores_no_leitor;
create policy no_leitor_interna on public.trabalhadores_no_leitor
  for all to authenticated using (true) with check (true);

-- --------------------------------------------------------------- passagens

create table if not exists public.passagens (
  id uuid primary key default gen_random_uuid(),
  trabalhador_id uuid references public.trabalhadores (id) on delete set null,
  leitor_id uuid references public.leitores (id) on delete set null,
  portao text not null,
  sentido text not null check (sentido in ('entrada', 'saida')),
  liberado boolean not null,
  -- Em uma palavra, por que foi liberado ou negado. É o que vira relatório.
  motivo text not null,
  -- A confiança que o leitor relatou no reconhecimento, de 0 a 100.
  confianca numeric,
  -- O identificador do evento no aparelho. O leitor reenvia o mesmo pedido
  -- quando não recebe resposta, e sem isto a mesma passagem entraria duas
  -- vezes — e a conta de quem está dentro da obra iria para o espaço.
  uuid_do_evento text,
  ocorrido_em timestamptz not null default now()
);

comment on table public.passagens is
  'Histórico de cada tentativa de passagem nos portões, liberada ou não.';

create unique index if not exists passagens_evento_unico
  on public.passagens (leitor_id, uuid_do_evento)
  where uuid_do_evento is not null;

create index if not exists passagens_por_trabalhador
  on public.passagens (trabalhador_id, ocorrido_em desc);

alter table public.passagens enable row level security;

drop policy if exists passagens_leitura_interna on public.passagens;
create policy passagens_leitura_interna on public.passagens
  for select to authenticated using (true);

-- --------------------------------------------------- quem está dentro

-- A última passagem liberada de cada pessoa. Se foi de entrada, está
-- dentro. É mais confiável que um campo "dentro" na tabela: o histórico é a
-- verdade, e um campo pode ficar desencontrado dele.
create or replace view public.trabalhadores_dentro
with (security_invoker = true)
as
select
  t.id,
  t.nome,
  t.empresa,
  t.funcao,
  t.tem_foto,
  ultima.portao,
  ultima.ocorrido_em as entrou_em
from public.trabalhadores t
join lateral (
  select p.portao, p.sentido, p.ocorrido_em
  from public.passagens p
  where p.trabalhador_id = t.id and p.liberado
  order by p.ocorrido_em desc
  limit 1
) ultima on true
where ultima.sentido = 'entrada';

comment on view public.trabalhadores_dentro is
  'Trabalhadores cuja última passagem liberada foi de entrada.';

revoke all on public.trabalhadores_dentro from anon;
grant select on public.trabalhadores_dentro to authenticated;

-- Os leitores, sem o segredo. Esta visão roda com os direitos de quem a
-- criou, de propósito: é assim que ela lê uma tabela que não tem política
-- de leitura. Só `authenticated` recebe permissão de consultá-la.
create or replace view public.leitores_do_painel
with (security_invoker = false)
as
select id, nome, portao, sentido, device_id, ativo, criado_em
from public.leitores;

comment on view public.leitores_do_painel is
  'Os leitores sem a coluna do segredo, que não deve sair do banco.';

revoke all on public.leitores_do_painel from anon, authenticated;
grant select on public.leitores_do_painel to authenticated;

-- --------------------------------------------------------- a decisão

-- O coração disto. O leitor chama esta função a cada rosto reconhecido e
-- recebe de volta se libera, e por quê.
--
-- A ordem das conferências é de propósito: do que é mais provável e mais
-- fácil de explicar para o que é mais raro. O primeiro motivo encontrado é
-- o que aparece na tela, e para quem está no portão "ASO vencido" é mais
-- útil que "fora do horário" se as duas coisas forem verdade.
create or replace function public.decidir_acesso(
  p_segredo text,
  p_codigo bigint,
  p_confianca numeric default null,
  p_evento text default null,
  p_device_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  -- `pessoa` e não `t`: um nome de uma letra colide com o apelido da tabela
  -- na consulta abaixo, e o plpgsql reclama de ambiguidade.
  l public.leitores;
  pessoa public.trabalhadores;
  ja_respondido public.passagens;
  agora timestamptz := now();
  hoje date;
  hora time;
  dentro boolean;
  motivo text;
  liberado boolean := false;
  recado text;
begin
  -- 1. O leitor é um leitor nosso?
  select * into l from public.leitores where segredo = p_segredo and ativo;
  if not found then
    -- Resposta curta de propósito: quem está tentando adivinhar o segredo
    -- não recebe pista nenhuma sobre o que existe aqui dentro.
    return jsonb_build_object('leitor', false);
  end if;

  -- 1b. É o mesmo aparelho de sempre?
  --
  -- O segredo mora num aparelho preso num poste. Se alguém o copiar para
  -- outro equipamento, o `device_id` não vai bater e o segredo não serve de
  -- nada. Na primeira conversa o leitor ainda não tem `device_id` gravado
  -- aqui, então ele fica preso ao primeiro que aparecer — é por isso que o
  -- segredo tem de ser gerado na hora de instalar, e não antes.
  if l.device_id is null and p_device_id is not null then
    update public.leitores set device_id = p_device_id where id = l.id;
    l.device_id := p_device_id;
  elsif l.device_id is not null and p_device_id is not null
        and l.device_id <> p_device_id then
    return jsonb_build_object('leitor', false, 'motivo', 'aparelho_diferente');
  end if;

  hoje := (agora at time zone 'America/Sao_Paulo')::date;
  hora := (agora at time zone 'America/Sao_Paulo')::time;

  -- 2. Este evento já foi respondido? O aparelho repete o pedido quando a
  -- resposta não chega, e a passagem não pode contar duas vezes.
  if p_evento is not null then
    select * into ja_respondido
    from public.passagens
    where leitor_id = l.id and uuid_do_evento = p_evento;
    if found then
      return jsonb_build_object(
        'leitor', true,
        'liberado', ja_respondido.liberado,
        'motivo', ja_respondido.motivo,
        'repetido', true,
        'trabalhador_id', ja_respondido.trabalhador_id,
        'codigo', p_codigo,
        'portao', l.portao,
        'sentido', l.sentido,
        'acao', l.acao_liberar,
        'parametros', l.parametros_liberar
      );
    end if;
  end if;

  -- 3. Quem é essa pessoa?
  select t.* into pessoa
  from public.trabalhadores t
  join public.trabalhadores_no_leitor nl on nl.trabalhador_id = t.id
  where nl.leitor_id = l.id and nl.codigo = p_codigo;

  if not found then
    motivo := 'nao_cadastrado';
    recado := 'Não reconhecido. Procure a portaria.';
  elsif not pessoa.ativo then
    motivo := 'inativo';
    recado := 'Acesso suspenso. Procure o RH.';
  elsif pessoa.aso_vence_em is not null and pessoa.aso_vence_em < hoje then
    motivo := 'aso_vencido';
    recado := 'ASO vencido. Procure o RH.';
  elsif pessoa.nr18_vence_em is not null and pessoa.nr18_vence_em < hoje then
    motivo := 'nr18_vencida';
    recado := 'Treinamento NR-18 vencido. Procure a segurança.';
  elsif pessoa.nr35_vence_em is not null and pessoa.nr35_vence_em < hoje then
    motivo := 'nr35_vencida';
    recado := 'Treinamento NR-35 vencido. Procure a segurança.';
  elsif pessoa.portoes is not null
        and array_length(pessoa.portoes, 1) is not null
        and not (l.portao = any (pessoa.portoes)) then
    motivo := 'portao_nao_permitido';
    recado := 'Você não passa por este portão.';
  elsif pessoa.horario_de is not null and pessoa.horario_ate is not null
        and not (hora between pessoa.horario_de and pessoa.horario_ate) then
    motivo := 'fora_do_horario';
    recado := 'Fora do seu horário de acesso.';
  else
    -- Já está dentro? Entrar duas vezes sem ter saído é o jeito clássico de
    -- a conta da obra mentir numa emergência, quando ela precisa estar
    -- certa. Vale nos dois sentidos.
    --
    -- A conferência é direto em `passagens`, e não pela visão
    -- `trabalhadores_dentro`: a visão roda com os direitos de quem a chama, e
    -- aqui dentro quem chama é o dono da função. Funcionaria, mas por um
    -- caminho sutil demais para alguém entender depois.
    select coalesce(
      (select p.sentido = 'entrada'
       from public.passagens p
       where p.trabalhador_id = pessoa.id and p.liberado
       order by p.ocorrido_em desc
       limit 1),
      false
    ) into dentro;

    if l.sentido = 'entrada' and dentro then
      motivo := 'ja_esta_dentro';
      recado := 'Você já está dentro. Procure a portaria.';
    elsif l.sentido = 'saida' and not dentro then
      motivo := 'nao_esta_dentro';
      recado := 'Sem registro de entrada. Procure a portaria.';
    else
      liberado := true;
      motivo := 'ok';
      recado := case
        when l.sentido = 'entrada' then 'Bem-vindo, ' || split_part(pessoa.nome, ' ', 1) || '!'
        else 'Até logo, ' || split_part(pessoa.nome, ' ', 1) || '!'
      end;
    end if;
  end if;

  -- O `exception` existe para a corrida: dois pedidos do mesmo evento
  -- chegando juntos passam os dois pela conferência do passo 2 e tentam
  -- gravar. O índice único barra o segundo, e aí a resposta certa é a que o
  -- primeiro gravou — não um erro, que deixaria a catraca travada com uma
  -- pessoa legítima na frente dela.
  begin
    insert into public.passagens
      (trabalhador_id, leitor_id, portao, sentido, liberado, motivo,
       confianca, uuid_do_evento)
    values
      (pessoa.id, l.id, l.portao, l.sentido, liberado, motivo,
       p_confianca, p_evento);
  exception
    when unique_violation then
      select * into ja_respondido
      from public.passagens
      where leitor_id = l.id and uuid_do_evento = p_evento;
      liberado := ja_respondido.liberado;
      motivo := ja_respondido.motivo;
  end;

  return jsonb_build_object(
    'leitor', true,
    'liberado', liberado,
    'motivo', motivo,
    'recado', recado,
    'trabalhador_id', pessoa.id,
    'nome', pessoa.nome,
    'codigo', p_codigo,
    'portao', l.portao,
    'sentido', l.sentido,
    'acao', l.acao_liberar,
    'parametros', l.parametros_liberar
  );
end;
$$;

comment on function public.decidir_acesso is
  'Decide se o leitor facial libera a passagem, e registra a tentativa. '
  'Chamada pela rota /api/acesso, que recebe o pedido do aparelho.';

-- O leitor não tem login: quem chama é a rota do servidor, com a chave
-- pública. A autenticação de verdade é o segredo do leitor, conferido na
-- primeira linha da função.
revoke all on function public.decidir_acesso(text, bigint, numeric, text, text) from public;
grant execute on function public.decidir_acesso(text, bigint, numeric, text, text) to anon, authenticated;

-- ---------------------------------------------------------- balde de rostos

-- A foto do trabalhador, que o Portalanza empurra para os leitores. Fica
-- privada: só funcionário logado lê, e só funcionário logado grava.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('rostos', 'rostos', false, 2000000, array['image/jpeg', 'image/png'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists rostos_interna on storage.objects;
create policy rostos_interna on storage.objects
  for all to authenticated
  using (bucket_id = 'rostos')
  with check (bucket_id = 'rostos');
