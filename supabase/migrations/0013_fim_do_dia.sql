-- Saída automática no fim do dia.
--
-- O problema: "dentro" é um estado que só sai por ação de alguém. Visitante
-- que foi embora pelo portão sem avisar fica dentro da obra para sempre no
-- banco. Trabalhador cuja última passagem foi uma entrada fica dentro para
-- sempre também — e aí, no dia seguinte, `decidir_acesso` recusa a entrada
-- dele com "Você já está dentro. Procure a portaria."
--
-- Isso não é detalhe de relatório: é o portão travando na cara de quem vem
-- trabalhar, por causa de uma saída que ninguém registrou ontem. Antes
-- desta migração, a obra acumulava gente presa "dentro" e um dia o leitor
-- começava a recusar metade do turno.
--
-- Então, todo dia às 23:50 de Brasília, quem ficou dentro sai:
--
-- - visitante vira "saiu", com `saida_automatica` ligado. A marca existe
--   para o registro não mentir: ninguém liberou essa saída, foi o sistema
--   fechando o dia. Num registro de portaria, "não sabemos" tem de ser
--   diferente de "o Carlos liberou".
-- - trabalhador ganha uma passagem de saída com motivo `fim_do_dia`, no
--   mesmo portão da entrada. É uma passagem como qualquer outra, então a
--   contagem de quem está dentro volta ao certo sozinha.
--
-- 23:50 e não 18:00 de propósito: hora extra em obra é comum, e tirar
-- alguém de dentro enquanto ele ainda está trabalhando criaria o defeito
-- inverso — ele tenta sair pelo leitor e ouve "sem registro de entrada".

alter table public.visitas
  add column saida_automatica boolean not null default false;

create extension if not exists pg_cron;

create or replace function public.fechar_o_dia() returns jsonb
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  visitantes integer := 0;
  trabalhadores integer := 0;
begin
  update public.visitas
     set status = 'saiu',
         saida_em = now(),
         saida_automatica = true
   where status = 'dentro';
  get diagnostics visitantes = row_count;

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
    'em', now()
  );
end;
$$;

-- Função nova nasce executável por `public`. Esta aqui tira TODO MUNDO de
-- dentro da obra de uma vez: não é para ficar na mão de quem faz login, e
-- muito menos de quem não faz. Só a tarefa agendada, que roda como
-- `postgres`, a chama.
revoke execute on function public.fechar_o_dia() from public, anon, authenticated;

-- 02:50 UTC é 23:50 em Brasília. O Brasil não tem mais horário de verão
-- desde 2019, então o fuso é fixo em UTC-3 e a conta não muda no ano.
select cron.schedule(
  'portalanza-fim-do-dia',
  '50 2 * * *',
  $cron$select public.fechar_o_dia()$cron$
);
