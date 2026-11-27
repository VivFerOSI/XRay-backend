-- Migración 005 — de quién viene la invitación a evaluar
--
-- Producción corre con DB_SYNCHRONIZE=false: las columnas no se crean solas.
-- Hay que ejecutar esto ANTES de desplegar el backend nuevo.
-- Es idempotente (IF NOT EXISTS), así que se puede repetir sin romper nada.
--
--   \i 005-origen-ronda.sql
--
-- ── Por qué
--
-- Una ronda de 360° se puede armar de dos maneras: la inicia la propia
-- persona evaluada desde su informe, o la organiza la empresa desde el panel.
-- Hasta ahora el sistema no distinguía una de otra, así que el correo decía
-- siempre lo mismo: "Fulano te eligió para aportar tu mirada".
--
-- En una evaluación organizada por la empresa esa frase es falsa y además
-- contraproducente: quien la recibe cree que lo eligió su jefe, y eso induce
-- las dos respuestas que vacían un 360° de contenido —callarse por miedo a
-- ser identificado, o contestar lo que se supone que el jefe quiere leer—.
--
-- `origen` guarda cuál de las dos fue, y el correo cambia en consecuencia.
-- Las rondas anteriores quedan en 'persona', que es lo que realmente fueron:
-- hasta la semana pasada era la única forma de abrir una.

ALTER TABLE evaluaciones_360
  ADD COLUMN IF NOT EXISTS origen varchar NOT NULL DEFAULT 'persona';

-- Comprobación: debería volver una fila con default 'persona'.
--
--   SELECT column_name, data_type, column_default
--     FROM information_schema.columns
--    WHERE table_name = 'evaluaciones_360'
--      AND column_name = 'origen';
