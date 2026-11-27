-- Migración 002 — datos previos editables desde el panel
--
-- Producción corre con DB_SYNCHRONIZE=false: las columnas no se crean solas.
-- Hay que ejecutar esto ANTES de desplegar el backend nuevo.
-- Es idempotente (IF NOT EXISTS), así que se puede repetir sin romper nada.
--
--   gcloud sql connect <instancia> --user=postgres --database=xray
--   \i 002-datos-extra.sql
--
-- ── Por qué
--
-- Hasta ahora los datos previos a las afirmaciones eran cuatro y fijos:
-- organización, sector, antigüedad y personas a cargo, cada uno con su columna.
-- Desde el panel se pueden agregar campos nuevos (por ejemplo un rango etario),
-- y esos no tienen columna propia ni conviene que la tengan: cambian seguido y
-- dependen de cada cuestionario.
--
-- `datos_extra` los guarda a todos juntos, con la `key` que les hayan puesto en
-- el editor. Los envíos anteriores quedan con un objeto vacío, que es
-- exactamente lo que corresponde: en ese momento esos campos no se preguntaban.

ALTER TABLE stress_test_submissions
  ADD COLUMN IF NOT EXISTS datos_extra jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Comprobación: debería devolver una fila con tipo jsonb y default '{}'.
--
--   SELECT column_name, data_type, column_default
--     FROM information_schema.columns
--    WHERE table_name = 'stress_test_submissions'
--      AND column_name = 'datos_extra';
