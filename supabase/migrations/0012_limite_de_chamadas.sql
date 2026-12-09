-- Freio na tela do visitante: código da obra e limite por telefone.
--
-- O que havia antes: /visitante aberto de qualquer lugar do mundo tocava a
-- portaria da obra, sem limite nenhum. Dois problemas diferentes:
--
-- - QUEM pode chamar. Nada ligava a chamada ao portão. Com o endereço do
--   site, um conhecido faz a portaria tocar de casa, à noite, de graça.
-- - QUANTAS vezes. Nada impedia mil chamadas em um minuto. Além de tocar
--   sem parar no celular de quem atende, cada chamada é uma linha com CPF
--   no banco.
--
-- O freio é em três camadas, e nenhuma delas resolve sozinha:
--
-- 1. O CÓDIGO DA OBRA, que vem no QR colado no portão. Não é senha — está
--    impresso num cartaz. O que ele garante é que, para chamar, foi preciso
--    estar no portão alguma vez. Quem já leu o QR guarda o código, e isso é
--    aceitável: o problema era o site aberto para o mundo, não o visitante
--    de ontem.
-- 2. O LIMITE POR TELEFONE, aqui no banco. 5 chamadas por hora pelo mesmo
--    número: folgado para quem errou o setor ou esperou e tentou de novo,
--    apertado para quem está brincando. Quem muda o telefone escapa deste
--    limite e cai no de baixo.
-- 3. O LIMITE DA OBRA, 40 chamadas por hora no total. É o teto que segura
--    um programa automático trocando de telefone a cada chamada. Num
--    canteiro de verdade, 40 visitantes por hora não acontece.
--
-- O Turnstile da Cloudflare entra fora do banco, em /api/chamar, porque
-- conferir o desafio exige um pedido HTTPS com a chave secreta. Ele é a
-- camada contra programa automático que passa pela tela; não substitui
-- estas duas, que são as que o banco impõe de verdade.
--
-- Por que o retorno virou jsonb: antes a função levantava exceção para CPF
-- inválido e o navegador só via "deu erro". Agora cada recusa tem nome, e a
-- tela pode dizer à pessoa o que fazer — que é diferente em cada caso.

-- O parâmetro novo não tem valor padrão de propósito: com padrão, a chamada
-- antiga (sem código) continuaria funcionando e o código da obra não
-- seguraria nada. Daí o DROP antes: a assinatura velha tem de morrer.
drop function public.abrir_visita(uuid, text, text, text, text, text, text, boolean);

create function public.abrir_visita(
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
  fone text;
  do_telefone integer;
  da_obra integer;
begin
  select * into o from public.obras
   where codigo = lower(btrim(coalesce(p_codigo_obra, ''))) and ativa;
  if not found then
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

-- A contagem por telefone roda a cada chamada, com alguém parado no portão
-- esperando. `regexp_replace` é imutável, então dá para indexar a expressão
-- e a conta não precisa ler a tabela inteira.
create index visitas_telefone_hora_idx
  on public.visitas (obra_id, (regexp_replace(telefone, '\D', '', 'g')), criada_em desc);
