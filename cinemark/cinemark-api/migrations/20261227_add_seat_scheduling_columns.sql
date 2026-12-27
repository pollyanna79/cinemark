ALTER TABLE ingressos
  ADD COLUMN IF NOT EXISTS agenda TIMESTAMP WITHOUT TIME ZONE;

ALTER TABLE registro_clientes
  ADD COLUMN IF NOT EXISTS dia_agendamento TIMESTAMP WITHOUT TIME ZONE;

UPDATE ingressos AS i
SET agenda = s.dia + s.horario_inicio
FROM sessoes AS s
WHERE i.sessao_id = s.id
  AND i.agenda IS NULL;
