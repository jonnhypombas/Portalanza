-- A obra decide se exige o código do QR.
--
-- O PEDIDO. "Quando o visitante for entrar, já pode colocar na tela para
-- escolher as pessoas, agora fica travado pedindo o QR Code. Faz assim pelo
-- menos para teste."
--
-- POR QUE ISSO NÃO É UM `if TESTE` NO SITE. A tentação era pôr o código da
-- obra numa variável de ambiente e acabou. Dois problemas: o código iria
-- para o HTML do site, público para sempre, e voltar atrás exigiria uma
-- publicação nova. Então quem decide é a própria obra, numa coluna. Ligar e
-- desligar é um UPDATE, e o código continua só no banco.
--
-- O QUE SE PERDE ENQUANTO ESTIVER DESLIGADO, dito com clareza: qualquer
-- pessoa que souber o endereço do site faz a portaria tocar, de onde
-- estiver. O código do QR era justamente o que impedia isso. O que continua
-- de pé: CPF válido, 5 chamadas por telefone por hora, 40 na obra por hora
-- e o Turnstile (quando as chaves estiverem configuradas). Ou seja, o risco
-- é incômodo — alguém tocando a campainha do almoxarifado 40 vezes numa
-- hora —, não é vazamento de nada.
--
-- Nasce `true` de propósito: obra nova exige código. Quem quiser abrir para
-- teste desliga explicitamente, e fica registrado qual obra está aberta.

alter table public.obras
  add column if not exists exige_codigo boolean not null default true;

-- Existe uma obra aceitando chamada sem código? Qual é o nome dela?
--
-- Devolve o NOME, nunca o código. A tela do visitante precisa saber se pode
-- mostrar os setores, e para isso basta "sim, e é a Obra principal" — dar o
-- código seria publicá-lo no HTML, que é exatamente o que esta migração
-- evita.
--
-- Exige UMA obra aberta, não "pelo menos uma": com duas, não há como saber
-- para qual obra a chamada deveria ir, e chamar a portaria errada é pior do
-- que pedir o QR.
create or replace function public.obra_aberta() returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = public
as $$
declare
  o public.obras;
  abertas integer;
begin
  select count(*) into abertas
    from public.obras where ativa and not exige_codigo;

  if abertas <> 1 then
    return jsonb_build_object('ok', false);
  end if;

  select * into o
    from public.obras where ativa and not exige_codigo;

  return jsonb_build_object('ok', true, 'nome', o.nome);
end;
$$;

revoke execute on function public.obra_aberta() from public;
grant execute on function public.obra_aberta() to anon, authenticated, service_role;

-- `abrir_visita` com código vazio: cai na obra aberta, se houver uma só.
--
-- Com código, nada muda — inclusive código errado continua respondendo
-- `obra_desconhecida`. A diferença é só o caso do campo vazio, que antes
-- era recusa certa e agora depende da obra ter sido aberta no banco.
create or replace function public.abrir_visita(
  p_id uuid,
  p_codigo_obra text,
  p_nome text,
  p_empresa text,
  p_telefone text,
  p_motivo text,
  p_setor_id text,
  p_cpf text,
  p_tem_selfie boolean default false
) returns jsonb
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  o public.obras;
  abertas integer;
  fone text;
  do_telefone integer;
  da_obra integer;
begin
  if length(btrim(coalesce(p_codigo_obra, ''))) > 0 then
    select * into o from public.obras
     where codigo = lower(btrim(p_codigo_obra)) and ativa;
  else
    select count(*) into abertas
      from public.obras where ativa and not exige_codigo;
    if abertas = 1 then
      select * into o from public.obras where ativa and not exige_codigo;
    end if;
  end if;

  -- `o.id is null` e não `if not found`: acima há mais de uma consulta, e
  -- `found` guarda o resultado da última delas, que é a contagem. Já
  -- escrevi esse engano antes; aqui ele daria "obra encontrada" sempre.
  if o.id is null then
    return jsonb_build_object('ok', false, 'motivo', 'obra_desconhecida');
  end if;

  if not public.cpf_valido(p_cpf) then
    return jsonb_build_object('ok', false, 'motivo', 'cpf_invalido');
  end if;

  -- Só os dígitos: "(11) 99999-9999" e "11999999999" são o mesmo telefone,
  -- e sem normalizar o limite não vale nada — bastava trocar a pontuação.
  fone := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
  if length(fone) < 10 then
    return jsonb_build_object('ok', false, 'motivo', 'telefone_invalido');
  end if;

  select count(*) into do_telefone
    from public.visitas v
   where v.obra_id = o.id
     and v.criada_em > now() - interval '1 hour'
     and regexp_replace(v.telefone, '\D', '', 'g') = fone;

  if do_telefone >= 5 then
    return jsonb_build_object('ok', false, 'motivo', 'muitas_do_telefone');
  end if;

  select count(*) into da_obra
    from public.visitas v
   where v.obra_id = o.id
     and v.criada_em > now() - interval '1 hour';

  if da_obra >= 40 then
    return jsonb_build_object('ok', false, 'motivo', 'muitas_da_obra');
  end if;

  insert into public.visitas
    (id, obra_id, nome, empresa, telefone, motivo, setor_id, status, tem_selfie)
  values (
    p_id,
    o.id,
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

  return jsonb_build_object('ok', true, 'motivo', 'ok');
end;
$$;

grant execute on function
  public.abrir_visita(uuid, text, text, text, text, text, text, text, boolean)
  to anon, authenticated, service_role;

-- A obra de hoje foi aberta à mão, e não aqui:
--
--   update public.obras set exige_codigo = false where nome = 'Obra principal';
--
-- Arquivo de migração descreve a forma do banco; qual obra está aberta é
-- decisão do dia, que o Marcelo muda quando quiser. Para voltar a exigir o
-- QR, o mesmo UPDATE com `true`.
