-- Conserto: o código da obra estava saindo pela API.
--
-- O que aconteceu. A migração 0009 criou a tabela `obras` e, logo abaixo,
-- liberou só quatro colunas para quem faz login:
--
--   grant select (id, nome, ativa, criada_em) on public.obras to authenticated;
--
-- e o comentário no alto do arquivo dizia, com todas as letras, que o
-- `codigo` ficava de fora. Só que o `grant` SOMA permissão, não substitui. E
-- o Supabase tem privilégio padrão para tabela nova em `public`: no instante
-- do `create table`, `anon` e `authenticated` já ganharam tudo. Faltou a
-- linha que tira — a 0009 revogou `visitas`, `funcionarios`, `trabalhadores`
-- e as outras, e passou batido justamente na tabela nova.
--
-- Resultado: `select codigo from obras` respondia 200 com o código para
-- qualquer funcionário logado. Não é o fim do mundo — o código está impresso
-- num cartaz no portão —, mas é exatamente o que o arquivo dizia que não
-- aconteceria, e é assim que a diferença entre a intenção e o banco cresce
-- até ninguém mais saber o que vale.
--
-- Quem achou foi `testes/seguranca-do-banco.js`, que pergunta à API em vez
-- de ler o arquivo de migração. É a razão de o teste existir.
--
-- A lição, para a próxima tabela: `grant` de coluna só vale depois de
-- `revoke all`. Em tabela nova, o `revoke` não é opcional.

revoke all on public.obras from anon, authenticated;
grant select (id, nome, ativa, criada_em) on public.obras to authenticated;
