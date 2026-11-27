-- Migración 004 — preguntas abiertas y segunda medición
--
-- Producción corre con DB_SYNCHRONIZE=false: las columnas no se crean solas.
-- Hay que ejecutar esto ANTES de desplegar el backend nuevo.
-- Es idempotente (IF NOT EXISTS), así que se puede repetir sin romper nada.
--
--   \i 004-abiertas-y-seguimiento.sql
--
-- ── Por qué
--
-- Dos cosas nuevas que el cuestionario puede pedir y que no puntúan:
--
-- * `respuestas_abiertas`: lo que la persona escribe en las preguntas de texto
--   libre. No se mide ni se compara; es lo que le sirve a quien acompaña el
--   proceso. Se guarda con la `key` de cada pregunta.
--
-- * `retrospectivas`: en la segunda vuelta, cuánto cambió cada pilar respecto
--   de la medición anterior, en una escala de "mucho peor" a "mucho mejor".
--   Se guarda con la key del pilar.
--
-- * `es_seguimiento`: distingue una segunda medición de una primera. Sin esto
--   los dos envíos de la misma persona serían indistinguibles.
--
-- Todo queda vacío en los envíos anteriores, que es lo correcto: en ese
-- momento no se preguntaba nada de esto.

ALTER TABLE stress_test_submissions
  ADD COLUMN IF NOT EXISTS respuestas_abiertas jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE stress_test_submissions
  ADD COLUMN IF NOT EXISTS retrospectivas jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE stress_test_submissions
  ADD COLUMN IF NOT EXISTS es_seguimiento boolean NOT NULL DEFAULT false;

-- Comprobación: deberían volver las tres filas.
--
--   SELECT column_name, data_type, column_default
--     FROM information_schema.columns
--    WHERE table_name = 'stress_test_submissions'
--      AND column_name IN ('respuestas_abiertas', 'retrospectivas', 'es_seguimiento');
