-- Conserto: o leitor do portão parou de funcionar na 0009.
--
-- O que aconteceu. A 0009 pôs `obra_id not null` em `passagens` e, de
-- propósito, NÃO deu valor padrão à coluna: "quem grava ali é função, e
-- função que não soube a obra deve falhar, não chutar". Certo — só que a
-- função que grava ali é `decidir_acesso`, e ela não foi atualizada. Então
-- todo rosto reconhecido no portão caía no `insert`, o `insert` batia no
-- not null, a função morria, e a rota /api/acesso respondia 503.
--
-- E 503 é a resposta que manda o aparelho entrar em contingência: depois de
-- três, ele passa a decidir sozinho com o cadastro guardado nele. Ou seja, o
-- efeito de uma coluna esquecida seria a obra inteira abrindo o portão pelo
-- cadastro de ontem — e ninguém olhando o banco veria o problema, porque o
-- banco está "funcionando".
--
-- Quem achou foi `testes/leitor-falso.js`, que chama a rota como o aparelho
-- chama: 11 das 17 verificações caíram de uma vez.
--
-- A obra vem do leitor (`l.obra_id`), que é a única coisa autenticada no
-- pedido: o aparelho se identifica pelo segredo, e o segredo é de um leitor,
-- que é de uma obra. O resto da função está igual à 0006/0007.

create or replace function public.decidir_acesso(
  p_segredo text,
  p_codigo bigint,
  p_confianca numeric default null,
  p_evento text default null,
  p_device_id text default null
) returns jsonb
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  l public.leitores;
  pessoa public.trabalhadores;
  ja_respondido public.passagens;
  agora timestamptz := clock_timestamp();
  hoje date;
  hora time;
  dentro boolean;
  motivo text;
  liberado boolean := false;
  recado text;
begin
  select * into l from public.leitores where segredo = p_segredo and ativo;
  if not found then
    return jsonb_build_object('leitor', false);
  end if;

  if l.device_id is null and p_device_id is not null then
    update public.leitores set device_id = p_device_id where id = l.id;
    l.device_id := p_device_id;
  elsif l.device_id is not null and p_device_id is not null
        and l.device_id <> p_device_id then
    return jsonb_build_object('leitor', false, 'motivo', 'aparelho_diferente');
  end if;

  hoje := (agora at time zone 'America/Sao_Paulo')::date;
  hora := (agora at time zone 'America/Sao_Paulo')::time;

  if p_evento is not null then
    select * into ja_respondido
    from public.passagens
    where leitor_id = l.id and uuid_do_evento = p_evento;
    if found then
      return jsonb_build_object(
        'leitor', true,
        'liberado', ja_respondido.liberado,
        'motivo', ja_respondido.motivo,
        'recado', ja_respondido.recado,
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

  -- A pessoa tem de ser da MESMA OBRA do leitor. Hoje o cadastro no leitor
  -- já garantiria isso, mas é de graça dizer de novo aqui: com duas obras no
  -- mesmo banco, um código repetido entre aparelhos de canteiros diferentes
  -- não pode abrir o portão errado.
  select t.* into pessoa
  from public.trabalhadores t
  join public.trabalhadores_no_leitor nl on nl.trabalhador_id = t.id
  where nl.leitor_id = l.id
    and nl.codigo = p_codigo
    and t.obra_id = l.obra_id;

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
    select coalesce(
      (select p.sentido = 'entrada'
       from public.passagens p
       where p.trabalhador_id = pessoa.id and p.liberado
       order by p.ordem desc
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

  begin
    -- `obra_id` é a linha nova. Sem ela, isto levantava exceção em TODA
    -- passagem desde a 0009.
    insert into public.passagens
      (trabalhador_id, leitor_id, obra_id, portao, sentido, liberado, motivo,
       recado, confianca, uuid_do_evento, ocorrido_em)
    values
      (pessoa.id, l.id, l.obra_id, l.portao, l.sentido, liberado, motivo,
       recado, p_confianca, p_evento, agora);
  exception
    when unique_violation then
      select * into ja_respondido
      from public.passagens
      where leitor_id = l.id and uuid_do_evento = p_evento;
      liberado := ja_respondido.liberado;
      motivo := ja_respondido.motivo;
      recado := ja_respondido.recado;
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
