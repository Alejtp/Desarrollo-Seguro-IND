-- =====================================================================
--  Migración 002 (Evaluación 4)
--  * sesiones: cada JWT lleva un identificador (jti) registrado aquí.
--    Al cerrar sesión o desactivar un usuario la sesión se revoca en el
--    servidor, de modo que el token deja de servir aunque no haya expirado
--    (ASVS V7 - invalidación de sesión).
-- =====================================================================
CREATE TABLE IF NOT EXISTS sesiones (
  jti        UUID PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  creada     TIMESTAMPTZ NOT NULL DEFAULT now(),
  expira     TIMESTAMPTZ NOT NULL,
  revocada   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_sesiones_usuario ON sesiones(usuario_id);
