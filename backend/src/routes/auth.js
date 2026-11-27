const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { query } = require('../db');
const log = require('../logger');
const { validar, z, texto } = require('../middleware/validar');
const { emitirToken, revocarSesion } = require('../middleware/auth');

const router = express.Router();

// Limita intentos de login/registro por IP (fuerza bruta).
const limitador = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.LOGIN_RATE_LIMIT || 10),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Demasiados intentos. Intente nuevamente en 15 minutos.' },
  handler: (req, res, _next, opciones) => {
    log.aviso('login_bloqueado', { resultado: 'rate_limit', ip: log.anonimizarIp(req.ip) });
    res.status(opciones.statusCode).json(opciones.message);
  },
});

// Hash ficticio para que el tiempo de respuesta sea igual exista o no el usuario.
const HASH_FALSO = '$2b$12$IcJPZ8kaQYOH2.EOPb3unOCiRm1H3WsH3ELRI0lD5e3x4875WuLCK';

const esquemaLogin = z.object({
  email: z.string().trim().toLowerCase().email().max(255),
  password: z.string().min(1).max(200),
});

router.post('/login', limitador, validar({ body: esquemaLogin }), async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const { rows } = await query(
      'SELECT id, nombre, rol, password_hash, activo FROM usuarios WHERE email = $1',
      [email]
    );
    const u = rows[0];
    const ok = await bcrypt.compare(password, u ? u.password_hash : HASH_FALSO);
    const datosLog = { usuario: log.anonimizarEmail(email), ip: log.anonimizarIp(req.ip) };
    if (!u || !ok || !u.activo) {
      // El motivo interno queda en el log; al cliente se le da un mensaje único.
      log.aviso('login', { ...datosLog, resultado: 'fallido', motivo: !u ? 'usuario_inexistente' : !ok ? 'clave_incorrecta' : 'usuario_inactivo' });
      return res.status(401).json({ error: 'Credenciales incorrectas' });
    }
    await emitirToken(res, u);
    log.info('login', { ...datosLog, resultado: 'exitoso', usuario_id: u.id, rol: u.rol });
    res.json({ id: u.id, nombre: u.nombre, rol: u.rol });
  } catch (e) { next(e); }
});

const esquemaRegistro = z.object({
  nombre: texto(100),
  email: z.string().trim().toLowerCase().email().max(255),
  password: z.string().min(8, 'Mínimo 8 caracteres').max(200),
});

// Registro público: siempre crea usuarios con rol "cliente".
router.post('/registro', limitador, validar({ body: esquemaRegistro }), async (req, res, next) => {
  try {
    const { nombre, email, password } = req.body;
    const hash = await bcrypt.hash(password, 12);
    const { rows } = await query(
      `INSERT INTO usuarios (nombre, email, password_hash, rol)
       VALUES ($1, $2, $3, 'cliente')
       ON CONFLICT (email) DO NOTHING
       RETURNING id, nombre, rol`,
      [nombre, email, hash]
    );
    if (!rows[0]) return res.status(409).json({ error: 'El correo ya está registrado' });
    await emitirToken(res, rows[0]);
    log.info('registro', { usuario: log.anonimizarEmail(email), resultado: 'exitoso', usuario_id: rows[0].id });
    res.status(201).json(rows[0]);
  } catch (e) { next(e); }
});

router.post('/logout', async (req, res, next) => {
  try {
    const id = req.usuario?.id;
    await revocarSesion(req, res);
    if (id) log.info('logout', { usuario_id: id, resultado: 'sesion_revocada' });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// Devuelve el usuario de la sesión o null (sin 401 para no ensuciar la consola).
router.get('/me', (req, res) => res.json(req.usuario ?? null));

module.exports = router;
