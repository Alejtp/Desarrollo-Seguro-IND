const jwt = require('jsonwebtoken');
const config = require('../config');

const COOKIE = 'pnk_token';

function opcionesCookie() {
  return {
    httpOnly: true,            // JavaScript del navegador no puede leer el token (mitiga XSS)
    secure: config.cookieSegura, // solo viaja por HTTPS en producción
    sameSite: 'strict',        // no se envía en peticiones cruzadas (mitiga CSRF)
    path: '/',
  };
}

function emitirToken(res, usuario) {
  const token = jwt.sign(
    { sub: usuario.id, nombre: usuario.nombre, rol: usuario.rol },
    config.jwt.secreto,
    { expiresIn: config.jwt.expira, algorithm: 'HS256' }
  );
  res.cookie(COOKIE, token, { ...opcionesCookie(), maxAge: 2 * 60 * 60 * 1000 });
}

function limpiarToken(res) {
  res.clearCookie(COOKIE, opcionesCookie());
}

// Lee el usuario si hay token válido; no exige sesión.
function usuarioOpcional(req, _res, next) {
  const token = req.cookies?.[COOKIE];
  if (token) {
    try {
      const p = jwt.verify(token, config.jwt.secreto, { algorithms: ['HS256'] });
      req.usuario = { id: p.sub, nombre: p.nombre, rol: p.rol };
    } catch {
      req.usuario = undefined;
    }
  }
  next();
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

module.exports = { emitirToken, limpiarToken, usuarioOpcional, requiereSesion, requiereAdmin };
