-- Cenário de teste para o reconhecimento facial dos portões.
--
-- Rode isto no editor de SQL do Supabase ANTES de `testes/leitor-falso.js`.
-- É idempotente: apaga o que já existe com o nome TESTE e recria.
--
-- Por que precisa disto: os leitores guardam um segredo e não têm política
-- de leitura nem de escrita, então a aplicação não cria leitor nenhum. Um
-- leitor novo é cadastrado aqui, à mão, na hora de instalar o aparelho — é
-- quando o segredo é gerado. O teste precisa dos mesmos três leitores e dos
-- mesmos quatro trabalhadores que `leitor-falso.js` espera.
--
-- Para APAGAR tudo depois, há `testes/fixtures-apagar.sql`.

begin;

delete from public.passagens
where trabalhador_id in (select id from public.trabalhadores where nome like 'TESTE %')
   or leitor_id in (select id from public.leitores where nome like 'TESTE %');
delete from public.trabalhadores_no_leitor
where leitor_id in (select id from public.leitores where nome like 'TESTE %');
delete from public.leitores where nome like 'TESTE %';
delete from public.trabalhadores where nome like 'TESTE %';

insert into public.leitores (nome, portao, sentido, segredo) values
  ('TESTE entrada portao 1', 'Portao 1', 'entrada', 'teste-segredo-entrada-p1-aaaaaa'),
  ('TESTE saida portao 1',   'Portao 1', 'saida',   'teste-segredo-saida-p1-aaaaaaa'),
  ('TESTE entrada portao 2', 'Portao 2', 'entrada', 'teste-segredo-entrada-p2-aaaaaa');

-- A Ana tem uma janela de horário que de propósito NÃO inclui agora: duas a
-- quatro horas à frente. Sem isso o teste dela dependeria da hora em que
-- alguém o rodasse.
insert into public.trabalhadores
  (nome, cpf, empresa, funcao, aso_vence_em, portoes, horario_de, horario_ate) values
  ('TESTE Ana Madrugada', '98765432100', 'Empreiteira B', 'Pintora', null, null,
   (now() at time zone 'America/Sao_Paulo')::time + interval '2 hours',
   (now() at time zone 'America/Sao_Paulo')::time + interval '4 hours'),
  ('TESTE Joao da Silva', '52998224725', 'Construtora A', 'Servente', null, null, null, null),
  ('TESTE Maria Portao2', '12345678909', 'Empreiteira B', 'Eletricista', null, array['Portao 2'], null, null),
  ('TESTE Pedro Vencido', '11144477735', 'Construtora A', 'Pedreiro', current_date - 1, null, null, null);

-- Os códigos são os que `leitor-falso.js` usa, escritos à mão de propósito:
-- calculá-los com row_number esconderia qual número é de quem.
--
-- Nos leitores do Portão 1 os códigos vão de 1 a 4; no Portão 2 começam em
-- 501. Serem diferentes é o ponto: é exatamente o caso que a tabela
-- `trabalhadores_no_leitor` existe para resolver, já que o número de cada
-- pessoa é atribuído pelo próprio aparelho.
insert into public.trabalhadores_no_leitor (leitor_id, trabalhador_id, codigo)
select l.id, t.id,
       case t.nome
         when 'TESTE Ana Madrugada' then 1
         when 'TESTE Joao da Silva' then 2
         when 'TESTE Maria Portao2' then 3
         when 'TESTE Pedro Vencido' then 4
       end
       + case when l.portao = 'Portao 2' then 500 else 0 end
from public.leitores l
cross join public.trabalhadores t
where l.nome like 'TESTE %' and t.nome like 'TESTE %';

commit;

select l.nome as leitor, l.sentido, t.nome as pessoa, nl.codigo
from public.trabalhadores_no_leitor nl
join public.leitores l on l.id = nl.leitor_id
join public.trabalhadores t on t.id = nl.trabalhador_id
order by l.nome, nl.codigo;
