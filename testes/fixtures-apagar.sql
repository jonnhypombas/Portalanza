-- Apaga o cenário de teste do reconhecimento facial.
--
-- Rode depois de `testes/leitor-falso.js`. O banco é o mesmo de produção,
-- então dado de teste não fica morando lá: um leitor de teste é um segredo
-- a mais circulando, e trabalhador de teste suja a conta de quem está
-- dentro da obra.
--
-- Só mexe no que começa com "TESTE ". Não encosta em nada real.

begin;

delete from public.passagens
where trabalhador_id in (select id from public.trabalhadores where nome like 'TESTE %')
   or leitor_id in (select id from public.leitores where nome like 'TESTE %');

delete from public.trabalhadores_no_leitor
where leitor_id in (select id from public.leitores where nome like 'TESTE %')
   or trabalhador_id in (select id from public.trabalhadores where nome like 'TESTE %');

delete from public.leitores where nome like 'TESTE %';
delete from public.trabalhadores where nome like 'TESTE %';

commit;

select
  (select count(*) from public.leitores where nome like 'TESTE %') as leitores_de_teste,
  (select count(*) from public.trabalhadores where nome like 'TESTE %') as trabalhadores_de_teste,
  (select count(*) from public.passagens) as passagens_no_total;
