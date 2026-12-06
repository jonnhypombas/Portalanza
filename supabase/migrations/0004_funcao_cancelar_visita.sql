-- Cancelamento pelo visitante, agora pelo mesmo caminho que ele já usa
-- para consultar o próprio status: uma função do banco.
--
-- Por que uma função, e não a política de 0003: o Postgres exige permissão
-- de leitura para um UPDATE que filtra linhas pelo WHERE, e o visitante não
-- tem (nem deve ter) política de SELECT em visitas. A função roda com os
-- poderes do dono do banco (security definer), então enxerga a linha, mas
-- só faz a única alteração permitida: 'chamando' → 'cancelada', na visita
-- daquele id.
--
-- Mesmo compromisso já aceito em status_da_visita: quem souber o id de uma
-- visita consegue cancelá-la. O id é um UUID sorteado no aparelho do
-- visitante e não aparece em nenhuma tela, e o pior resultado possível é
-- parar de tocar uma chamada que ainda ninguém atendeu.

drop policy if exists visitas_cancelamento_publico on visitas;

create or replace function cancelar_visita(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  linhas integer;
begin
  update visitas
     set status = 'cancelada'
   where id = p_id
     and status = 'chamando';

  get diagnostics linhas = row_count;
  return linhas > 0;
end;
$$;

revoke all on function cancelar_visita(uuid) from public;
grant execute on function cancelar_visita(uuid) to anon, authenticated;
