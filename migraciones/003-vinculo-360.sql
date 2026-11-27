-- Migración 003 — vínculo del evaluador en la evaluación 360°
--
-- Producción corre con DB_SYNCHRONIZE=false: la columna no se crea sola.
-- Hay que ejecutar esto ANTES de desplegar el backend nuevo.
-- Es idempotente (IF NOT EXISTS), así que se puede repetir sin romper nada.
--
--   \i 003-vinculo-360.sql
--
-- ── Por qué
--
-- Hasta ahora de cada evaluador se guardaba sólo nombre y correo, y el
-- comparativo promediaba a todos juntos. Para contrastar la mirada de la
-- jefatura con la del equipo hace falta saber a qué grupo pertenece cada uno.
--
-- Queda nullable a propósito: las rondas que ya existen no tienen vínculo
-- —nunca se preguntó— y los cuestionarios que no definan grupos siguen
-- funcionando con un único promedio, igual que antes.

ALTER TABLE evaluadores_360
  ADD COLUMN IF NOT EXISTS vinculo varchar;

-- Comprobación: debería devolver una fila, de tipo character varying y nullable.
--
--   SELECT column_name, data_type, is_nullable
--     FROM information_schema.columns
--    WHERE table_name = 'evaluadores_360'
--      AND column_name = 'vinculo';
