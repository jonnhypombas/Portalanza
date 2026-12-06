-- Primeira tentativa de deixar o visitante cancelar a própria chamada:
-- uma política de UPDATE para quem não tem login.
--
-- ATENÇÃO: isto NÃO funciona na prática, e a correção está em
-- 0004_funcao_cancelar_visita.sql. O Postgres só deixa um UPDATE com
-- cláusula WHERE alterar linhas que o usuário também consegue LER, e o
-- visitante (anon) não tem nenhuma política de SELECT em visitas de
-- propósito. Resultado: a API respondia 204, mas zero linhas mudavam.
-- A migração fica registrada para a história do banco ficar honesta.

create policy visitas_cancelamento_publico
  on visitas
  for update
  to anon, authenticated
  using (status = 'chamando')
  with check (
    status = 'cancelada'
    and autorizada_em is null
    and autorizada_por is null
    and saida_em is null
    and saida_liberada_por is null
  );
