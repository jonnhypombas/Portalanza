-- As funções auxiliares das políticas não precisam ficar abertas ao visitante.
--
-- Função nova em Postgres nasce executável por `public`, que inclui o papel
-- `anon` — quem abre o site sem login. As migrações 0009 e 0010 criaram cinco
-- auxiliares para as políticas de acesso e não mexeram nisso, então todas
-- ficaram chamáveis em /rest/v1/rpc/... por qualquer um. O verificador do
-- Supabase aponta isso, e com razão.
--
-- Nenhuma delas vaza nada sério — para quem não fez login, `minha_obra()` e
-- `sou_administrador()` respondem nulo e falso, e `obra_padrao()` devolve o
-- id da obra, não o código do QR. Mas superfície aberta sem motivo é
-- superfície: cada uma dessas é um endereço que alguém pode sondar, e um dia
-- uma delas ganha um parâmetro novo e passa a responder algo que importa.
--
-- QUEM AINDA PRECISA, E POR QUÊ. Expressão de política é avaliada com os
-- privilégios de quem fez o pedido, não de quem escreveu a política. Então
-- `authenticated` TEM de poder executar as funções que aparecem nas
-- políticas dele — tirar daí quebraria o painel inteiro. O mesmo vale para
-- `obra_padrao()`, que é valor padrão de coluna e roda como quem insere.
--
-- E `selfie_permitida` fica como está, aberta: ela é usada na política que
-- deixa o VISITANTE subir a foto no portão, e visitante não tem login.

revoke execute on function public.minha_obra() from public, anon;
grant  execute on function public.minha_obra() to authenticated, service_role;

revoke execute on function public.sou_administrador() from public, anon;
grant  execute on function public.sou_administrador() to authenticated, service_role;

revoke execute on function public.obra_do_leitor(uuid) from public, anon;
grant  execute on function public.obra_do_leitor(uuid) to authenticated, service_role;

revoke execute on function public.obra_padrao() from public, anon;
grant  execute on function public.obra_padrao() to authenticated, service_role;

revoke execute on function public.rosto_da_minha_obra(text) from public, anon;
grant  execute on function public.rosto_da_minha_obra(text) to authenticated, service_role;
