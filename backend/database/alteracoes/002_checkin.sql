-- Rode só se você criou o banco com uma versão antiga do schema.sql
-- (sem a coluna abaixo). Quem rodar o schema.sql atual já tem tudo.
ALTER TABLE viagens
    ADD COLUMN IF NOT EXISTS qr_token VARCHAR(64);

CREATE UNIQUE INDEX IF NOT EXISTS viagens_qr_token_uk
    ON viagens (qr_token);