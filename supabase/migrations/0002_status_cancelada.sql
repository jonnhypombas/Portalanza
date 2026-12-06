-- O visitante pode desistir da chamada antes de alguém atender.
-- Uma visita desistida fica em 'cancelada': não toca mais no painel e não
-- conta como recusa, porque ninguém decidiu nada sobre ela.

alter type status_visita add value if not exists 'cancelada';
