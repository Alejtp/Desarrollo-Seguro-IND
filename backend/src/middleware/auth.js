const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('../config');
const { query } = require('../db');

const COOKIE = 'pnk_token';
const DURACION_MS = 2 * 60 * 60 * 1000; // vigencia de la sesión: 2 horas

function opcionesCookie() {
  return {
    httpOnly: true,              // JavaScript del navegador no puede leer el token (mitiga XSS)
    secure: config.cookieSegura, // solo viaja por HTTPS en producción
    sameSite: 'strict',          // no se envía en peticiones cruzadas (mitiga CSRF)
    path: '/',
  };
}

// Crea la sesión en la BD y entrega el JWT (con su jti) en una cookie.
async function emitirToken(res, usuario) {
  const jti = crypto.randomUUID();
  const expira = new Date(Date.now() + DURACION_MS);
  await query('INSERT INTO sesiones (jti, usuario_id, expira) VALUES ($1, $2, $3)', [jti, usuario.id, expira]);
  const token = jwt.sign(
    { sub: usuario.id, nombre: usuario.nombre, rol: usuario.rol, jti },
    config.jwt.secreto,
    { expiresIn: Math.floor(DURACION_MS / 1000), algorithm: 'HS256' }
  );
  res.cookie(COOKIE, token, { ...opcionesCookie(), maxAge: DURACION_MS });
}

// Revoca la sesión en el servidor: el token deja de ser válido aunque alguien
// lo haya copiado y todavía no haya expirado.
async function revocarSesion(req, res) {
  if (req.sesionJti) {
    await query('UPDATE sesiones SET revocada = now() WHERE jti = $1 AND revocada IS NULL', [req.sesionJti]);
  }
  res.clearCookie(COOKIE, opcionesCookie());
}

// Lee el usuario si hay un token válido Y su sesión sigue vigente en la BD.
// El rol y el estado se toman de la BD (no del token) para que un cambio de
// rol o una desactivación tengan efecto inmediato.
async function usuarioOpcional(req, _res, next) {
  const token = req.cookies?.[COOKIE];
  if (!token) return next();
  let p;
  try {
    p = jwt.verify(token, config.jwt.secreto, { algorithms: ['HS256'] });
  } catch {
    return next();
  }
  try {
    const { rows } = await query(
      `SELECT u.id, u.nombre, u.rol
         FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id
        WHERE s.jti = $1 AND s.revocada IS NULL AND s.expira > now() AND u.activo`,
      [p.jti]
    );
    if (rows[0]) {
      req.usuario = rows[0];
      req.sesionJti = p.jti;
    }
    next();
  } catch (e) {
    next(e);
  }
}

function requiereSesion(req, res, next) {
  if (!req.usuario) return res.status(401).json({ error: 'Debe iniciar sesión' });
  next();
}

function requiereAdmin(req, res, next) {
  if (!req.usuario) return res.status(401).json({ error: 'Debe iniciar sesión' });
  if (req.usuario.rol !== 'admin') return res.status(403).json({ error: 'Acceso no autorizado' });
  next();
}

module.exports = { emitirToken, revocarSesion, usuarioOpcional, requiereSesion, requiereAdmin, DURACION_MS };
