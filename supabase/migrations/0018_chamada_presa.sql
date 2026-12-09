-- A chamada que ficou tocando para sempre.
--
-- Achei isto limpando o banco depois dos testes dos avisos: três visitas
-- paradas em `chamando`, uma delas do dia anterior. Não é defeito dos
-- avisos — é um buraco que estava lá desde o começo.
--
-- Como acontece: o visitante abre a chamada e o celular dele morre antes de
-- desistir — bateria, sinal, navegador fechado. Ninguém encerra nada, e a
-- linha fica em `chamando` no banco até o fim dos tempos.
--
-- O painel já se protege disso na tela: chamada com mais de 90 segundos
-- para de aparecer (ver `aindaTocando` em src/app/painel/page.tsx). Mas o
-- banco continua dizendo que aquela pessoa está chamando, e num registro de
-- portaria isso é mentira que vai ficando. `fechar_o_dia` fechava quem
-- estava "dentro" e passava direto por quem estava "chamando".
--
-- Então o fim do dia passa a cancelar também as chamadas que ninguém
-- atendeu. Cancelada é o estado certo: é o mesmo que o visitante grava
-- quando desiste pelo celular dele. E só as de mais de uma hora, para nunca
-- encostar numa chamada que esteja tocando de verdade na virada.

create or replace function public.fechar_o_dia() returns jsonb
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  visitantes integer := 0;
  trabalhadores integer := 0;
  presas integer := 0;
begin
  update public.visitas
     set status = 'saiu',
         saida_em = now(),
         saida_automatica = true
   where status = 'dentro';
  get diagnostics visitantes = row_count;

  -- Chamadas que ninguém atendeu e ninguém encerrou. Uma hora de folga: às
  -- 23:50 não pode haver dúvida sobre uma chamada aberta às 23:49.
  update public.visitas
     set status = 'cancelada'
   where status = 'chamando'
     and criada_em < now() - interval '1 hour';
  get diagnostics presas = row_count;

  -- `leitor_id` nulo: não houve leitor nenhum, foi o fim do dia. A coluna
  -- aceita nulo (ON DELETE SET NULL), e `ordem` é identity — não se escreve.
  insert into public.passagens
    (trabalhador_id, leitor_id, portao, sentido, liberado, motivo, obra_id)
  select d.id, null, d.portao, 'saida', true, 'fim_do_dia', t.obra_id
    from public.trabalhadores_dentro d
    join public.trabalhadores t on t.id = d.id;
  get diagnostics trabalhadores = row_count;

  return jsonb_build_object(
    'visitantes', visitantes,
    'trabalhadores', trabalhadores,
    'chamadas_presas', presas,
    'em', now()
  );
end;
$$;

revoke execute on function public.fechar_o_dia() from public, anon, authenticated;
