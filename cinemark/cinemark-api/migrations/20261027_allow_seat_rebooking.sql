ALTER TABLE ingressos DROP CONSTRAINT IF EXISTS uc_sessao_assento;
DROP INDEX IF EXISTS uc_sessao_assento;

CREATE UNIQUE INDEX IF NOT EXISTS uc_sessao_assento_agenda
  ON ingressos (sessao_id, assento_id, agenda);
