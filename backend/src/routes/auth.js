const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { query } = require('../db');
const { validar, z, texto } = require('../middleware/validar');
const { emitirToken, limpiarToken } = require('../middleware/auth');

const router = express.Router();

// Limita intentos de login/registro por IP (fuerza bruta).
const limitador = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Demasiados intentos. Intente nuevamente en 15 minutos.' },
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
    if (!u || !ok || !u.activo) {
      return res.status(401).json({ error: 'Credenciales incorrectas' });
    }
    emitirToken(res, u);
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
    emitirToken(res, rows[0]);
    res.status(201).json(rows[0]);
  } catch (e) { next(e); }
});

router.post('/logout', (_req, res) => {
  limpiarToken(res);
  res.json({ ok: true });
});

// Devuelve el usuario de la sesión o null (sin 401 para no ensuciar la consola).
router.get('/me', (req, res) => res.json(req.usuario ?? null));

module.exports = router;
