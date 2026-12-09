-- Avisos no celular com o aplicativo fechado (Web Push).
--
-- O PROBLEMA. O painel só toca enquanto está aberto na tela. Fechado — e na
-- obra ele fica fechado o tempo todo, porque o engenheiro está medindo
-- parede, não olhando celular — a chamada do portão não avisa ninguém. O
-- visitante toca, espera 60 segundos e vai embora.
--
-- COMO FUNCIONA. Cada aparelho que liga os avisos ganha um endereço próprio
-- no serviço de notificação do navegador (Apple, Google), e é esse endereço
-- que guardamos aqui. Quando uma chamada abre, o servidor manda uma
-- mensagem para os endereços do setor chamado, e o celular acorda e avisa.
--
-- POR QUE O ENDEREÇO É SEGREDO. Quem tem o endereço e as duas chaves do
-- aparelho consegue fazer aquele celular mostrar notificação — não consegue
-- ler nada, mas consegue incomodar. Então esta tabela não tem permissão
-- nenhuma para ninguém: nem anon, nem funcionário logado. Tudo passa por
-- função, como o resto do projeto.
--
-- POR QUE O SETOR NÃO ESTÁ GUARDADO AQUI. Porque ele muda. Guardar uma
-- cópia do setor junto da assinatura é garantir que um dia o almoxarife vire
-- engenheiro e continue recebendo as chamadas do almoxarifado. O setor é
-- lido de `funcionarios` na hora de avisar, que é o único lugar onde ele é
-- verdade.

create table if not exists public.assinaturas_push (
  -- O endereço que o navegador deu. É a identidade do aparelho: cada
  -- celular tem um, e ele muda sozinho de vez em quando (ver `falhas`).
  endpoint text primary key,
  funcionario_id uuid not null references public.funcionarios(id) on delete cascade,
  -- As duas chaves com que a mensagem é embaralhada para aquele aparelho.
  -- Nem o serviço da Apple nem o da Google conseguem ler o conteúdo.
  p256dh text not null,
  auth text not null,
  criada_em timestamptz not null default now(),
  -- Quantas vezes o serviço de notificação recusou. Três seguidas e a
  -- assinatura é apagada: aparelho trocado, app desinstalado ou aviso
  -- desligado nos ajustes do celular.
  falhas integer not null default 0
);

create index if not exists assinaturas_push_funcionario_idx
  on public.assinaturas_push (funcionario_id);

alter table public.assinaturas_push enable row level security;

-- Nenhuma política e nenhuma permissão, de propósito: não existe caminho
-- direto até esta tabela. Só as funções abaixo.
revoke all on public.assinaturas_push from anon, authenticated;

-- ------------------------------------------------------------------ chaves

-- A chave com que o servidor do site se identifica para o banco.
--
-- Existe pelo mesmo motivo que `leitores.segredo`: a rota /api/chamar roda
-- no servidor, mas fala com o banco com a chave publicável, que é a de
-- visitante. Para ela poder ler os endereços dos aparelhos — que visitante
-- nenhum pode ler — ela apresenta esta chave.
--
-- O valor NÃO está neste arquivo, e NEM NO BANCO. O que está guardado é o
-- resumo criptográfico (SHA-256) dele: dá para conferir uma chave
-- apresentada, não dá para descobrir a chave a partir do que está gravado.
-- A chave mesma só existe na Vercel, em PORTALANZA_CHAVE_DO_SERVIDOR.
--
-- Isso não é zelo exagerado: a tabela aparece em qualquer cópia de segurança
-- do banco, e cópia de banco circula por mais mãos do que variável de
-- ambiente de servidor.
create table if not exists public.chaves_do_servidor (
  nome text primary key,
  -- O SHA-256 da chave, em hexadecimal. Nunca a chave.
  valor text not null,
  criada_em timestamptz not null default now()
);

alter table public.chaves_do_servidor enable row level security;
revoke all on public.chaves_do_servidor from anon, authenticated;

-- Confere uma chave apresentada pelo servidor do site.
--
-- Fica sem permissão para todo mundo de propósito: só é chamada de dentro
-- das funções abaixo, que rodam como dono e por isso não precisam de
-- permissão. Assim ela não entra na lista de funções que o visitante pode
-- chamar — que é uma lista que a gente mantém curta e sabe de cor.
create or replace function public.chave_do_servidor_vale(
  p_nome text,
  p_chave text
) returns boolean
  language sql
  stable
  security definer
  set search_path = public
as $$
  select coalesce(length(p_chave), 0) >= 20
     and exists (
       select 1 from public.chaves_do_servidor
        where nome = p_nome
          and valor = encode(
                extensions.digest(coalesce(p_chave, ''), 'sha256'), 'hex')
     );
$$;

revoke execute on function public.chave_do_servidor_vale(text, text)
  from public, anon, authenticated;
grant execute on function public.chave_do_servidor_vale(text, text) to service_role;

-- --------------------------------------------------------------- funções

-- Liga os avisos neste aparelho.
--
-- Note o que não entra por parâmetro: quem é o funcionário. Quem descobre é
-- o banco, pelo login, igual a `decidir_visita`. Assim o aparelho não
-- consegue assinar as chamadas de outro setor.
create or replace function public.guardar_assinatura(
  p_endpoint text,
  p_p256dh text,
  p_auth text
) returns jsonb
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_funcionario uuid;
begin
  if coalesce(length(p_endpoint), 0) < 20
     or coalesce(length(p_p256dh), 0) < 20
     or coalesce(length(p_auth), 0) < 8 then
    return jsonb_build_object('ok', false, 'motivo', 'assinatura_invalida');
  end if;

  select id into v_funcionario
    from public.funcionarios
   where usuario_id = auth.uid() and ativo
   limit 1;

  if v_funcionario is null then
    return jsonb_build_object('ok', false, 'motivo', 'sem_funcionario');
  end if;

  -- `on conflict` porque o mesmo celular pode ser de outra pessoa amanhã:
  -- o endereço é do aparelho, não da pessoa. Quem assina por último manda.
  insert into public.assinaturas_push (endpoint, funcionario_id, p256dh, auth)
  values (p_endpoint, v_funcionario, p_p256dh, p_auth)
  on conflict (endpoint) do update
     set funcionario_id = v_funcionario,
         p256dh = excluded.p256dh,
         auth = excluded.auth,
         criada_em = now(),
         falhas = 0;

  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.guardar_assinatura(text, text, text) from public, anon;
grant execute on function public.guardar_assinatura(text, text, text) to authenticated, service_role;

-- Desliga os avisos neste aparelho. Só apaga a própria assinatura.
create or replace function public.apagar_assinatura(p_endpoint text)
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_funcionario uuid;
begin
  select id into v_funcionario
    from public.funcionarios
   where usuario_id = auth.uid() and ativo
   limit 1;

  if v_funcionario is null then
    return jsonb_build_object('ok', false, 'motivo', 'sem_funcionario');
  end if;

  delete from public.assinaturas_push
   where endpoint = p_endpoint and funcionario_id = v_funcionario;

  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.apagar_assinatura(text) from public, anon;
grant execute on function public.apagar_assinatura(text) to authenticated, service_role;

-- Quem avisar sobre esta chamada, e o que dizer.
--
-- Devolve também o status, porque o servidor chama isto mais de uma vez: o
-- primeiro aviso sai na hora, e os seguintes só saem enquanto a visita
-- continuar em `chamando`. Decidida ou desistida, para de tocar.
--
-- Esta é a única função do projeto que entrega os endereços dos aparelhos, e
-- ela exige a chave do servidor. Sem a chave certa não devolve nada — é por
-- isso que ela pode ficar liberada para `anon`: a rota do site fala com o
-- banco com a chave publicável, que é a de visitante.
create or replace function public.assinaturas_da_chamada(
  p_visita uuid,
  p_chave text
) returns jsonb
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_visita record;
  v_assinaturas jsonb;
begin
  if not public.chave_do_servidor_vale('avisos_push', p_chave) then
    return jsonb_build_object('ok', false, 'motivo', 'chave_invalida');
  end if;

  select id, nome, empresa, setor_id, status, obra_id, criada_em
    into v_visita
    from public.visitas
   where id = p_visita;

  if not found then
    return jsonb_build_object('ok', false, 'motivo', 'nao_encontrada');
  end if;

  select coalesce(
           jsonb_agg(jsonb_build_object(
             'endpoint', a.endpoint,
             'p256dh', a.p256dh,
             'auth', a.auth
           )),
           '[]'::jsonb
         )
    into v_assinaturas
    from public.assinaturas_push a
    join public.funcionarios f on f.id = a.funcionario_id
   where f.ativo
     and f.obra_id = v_visita.obra_id
     and f.setor_id = v_visita.setor_id;

  return jsonb_build_object(
    'ok', true,
    'status', v_visita.status,
    'nome', v_visita.nome,
    'empresa', v_visita.empresa,
    'setor_id', v_visita.setor_id,
    'criada_em', v_visita.criada_em,
    'assinaturas', v_assinaturas
  );
end;
$$;

revoke execute on function public.assinaturas_da_chamada(uuid, text) from public;
grant execute on function public.assinaturas_da_chamada(uuid, text)
  to anon, authenticated, service_role;

-- O serviço de notificação recusou este endereço.
--
-- Pode ser passageiro (o aparelho está sem internet) ou definitivo (o app
-- foi desinstalado, a pessoa desligou os avisos nos ajustes). Na terceira
-- recusa seguida a assinatura sai da tabela: endereço morto na lista é
-- tempo gasto a cada chamada, para sempre.
create or replace function public.assinatura_falhou(
  p_endpoint text,
  p_chave text,
  p_definitivo boolean default false
) returns jsonb
  language plpgsql
  security definer
  set search_path = public
as $$
begin
  if not public.chave_do_servidor_vale('avisos_push', p_chave) then
    return jsonb_build_object('ok', false, 'motivo', 'chave_invalida');
  end if;

  if p_definitivo then
    delete from public.assinaturas_push where endpoint = p_endpoint;
    return jsonb_build_object('ok', true, 'apagada', true);
  end if;

  update public.assinaturas_push
     set falhas = falhas + 1
   where endpoint = p_endpoint;

  delete from public.assinaturas_push
   where endpoint = p_endpoint and falhas >= 3;

  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.assinatura_falhou(text, text, boolean) from public;
grant execute on function public.assinatura_falhou(text, text, boolean)
  to anon, authenticated, service_role;
