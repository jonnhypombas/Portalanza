-- Decidir visita: só do próprio setor, e só por função.
--
-- O que havia antes: `visitas_decisao_interna`, uma política UPDATE com
-- `using (true)` e `with check (true)` para qualquer funcionário logado. Em
-- cima dela, `autorizarEntrada(id, funcionarioId)` mandava o id do
-- funcionário DO NAVEGADOR. Duas consequências:
--
-- - a engenharia liberava a entrada de quem chamou o almoxarifado, e o
--   contrário também. Setor nenhum era respeitado;
-- - o `autorizada_por` era o que o navegador dissesse. Trocar o número no
--   caminho e a liberação aparecia no nome de outra pessoa. Num registro de
--   portaria, que é o que se olha quando algo dá errado na obra, isso é o
--   pior defeito possível: o papel fica certo e a assinatura, errada.
--
-- Agora o UPDATE direto não existe mais. A decisão passa por
-- `decidir_visita`, que descobre quem está pedindo pelo próprio login
-- (`auth.uid()`), confere obra e setor, e só então grava. O navegador não
-- manda mais o id de ninguém: não tem como mandar.
--
-- O status também é conferido: liberar e recusar só valem em "chamando",
-- saída só em "dentro". Antes, dois toques no botão gravavam duas vezes.

create or replace function public.decidir_visita(p_id uuid, p_decisao text)
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  f public.funcionarios;
  v public.visitas;
  linhas integer;
begin
  select * into f from public.funcionarios
   where usuario_id = auth.uid() and ativo;
  if not found then
    return jsonb_build_object('ok', false, 'motivo', 'sem_funcionario');
  end if;

  select * into v from public.visitas where id = p_id;
  if not found then
    return jsonb_build_object('ok', false, 'motivo', 'nao_encontrada');
  end if;

  if v.obra_id is distinct from f.obra_id then
    return jsonb_build_object('ok', false, 'motivo', 'outra_obra');
  end if;

  if v.setor_id is distinct from f.setor_id then
    return jsonb_build_object(
      'ok', false, 'motivo', 'outro_setor', 'setor', v.setor_id
    );
  end if;

  if p_decisao = 'liberar' then
    update public.visitas
       set status = 'dentro', autorizada_em = now(), autorizada_por = f.id
     where id = p_id and status = 'chamando';

  elsif p_decisao = 'recusar' then
    update public.visitas
       set status = 'recusada', autorizada_em = now(), autorizada_por = f.id
     where id = p_id and status = 'chamando';

  -- O visitante desligou e quem atendeu encerra do lado de cá. Não é
  -- decisão sobre entrar: é fechar uma chamada que ficaria tocando para
  -- sempre se o pedido do celular dele não tivesse chegado.
  elsif p_decisao = 'desistencia' then
    update public.visitas
       set status = 'cancelada'
     where id = p_id and status = 'chamando';

  elsif p_decisao = 'saida' then
    update public.visitas
       set status = 'saiu', saida_em = now(), saida_liberada_por = f.id
     where id = p_id and status = 'dentro';

  else
    return jsonb_build_object('ok', false, 'motivo', 'decisao_invalida');
  end if;

  get diagnostics linhas = row_count;
  if linhas = 0 then
    return jsonb_build_object(
      'ok', false, 'motivo', 'status_nao_permite', 'status', v.status
    );
  end if;

  return jsonb_build_object('ok', true, 'motivo', 'ok');
end;
$$;

-- Função nova nasce executável por `public`, que inclui o visitante. Aqui
-- não faz diferença de segurança — sem login, `auth.uid()` é nulo e a
-- função para no primeiro `if` —, mas não há motivo para deixar o visitante
-- sondando ids de visita.
revoke execute on function public.decidir_visita(uuid, text) from public, anon;
grant execute on function public.decidir_visita(uuid, text) to authenticated, service_role;

-- E o UPDATE direto vai embora, política e permissão. Ler a tabela continua
-- liberado para a obra: é o painel.
drop policy visitas_decisao_interna on public.visitas;
revoke all on public.visitas from authenticated;
grant select on public.visitas to authenticated;
