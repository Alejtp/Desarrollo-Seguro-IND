// Construcción de la aplicación Express (sin abrir el puerto), para poder
// usarla tanto en el servidor (index.js) como en las pruebas de integración.
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const os = require('os');
const config = require('./config');
const db = require('./db');
const log = require('./logger');
const { usuarioOpcional } = require('./middleware/auth');

const VERSION = process.env.APP_VERSION || 'dev';

const app = express();

// Detrás de Nginx + ALB + Cloudflare: confiar en X-Forwarded-For para
// obtener la IP real (rate limit) y en X-Forwarded-Proto.
app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS || 3));
app.disable('x-powered-by');

app.use(helmet());
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
if (process.env.NODE_ENV !== 'test') app.use(morgan(config.produccion ? 'combined' : 'dev'));
app.use(
  '/api',
  rateLimit({ windowMs: 60 * 1000, limit: Number(process.env.API_RATE_LIMIT || 300), standardHeaders: 'draft-7', legacyHeaders: false })
);

// Rutas dinámicas que nunca deben quedar en caché (Cloudflare/navegador):
// se usan para el health check del balanceador y la prueba de continuidad.
const sinCache = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};

app.get('/api/health', sinCache, async (_req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ estado: 'ok', version: VERSION, instancia: process.env.INSTANCE_ID || os.hostname(), hora: new Date().toISOString() });
  } catch {
    res.status(503).json({ estado: 'sin-bd' });
  }
});

// Versión publicada (commit de Git): la usa el script de despliegue para verificar.
app.get('/api/version', sinCache, (_req, res) => {
  res.json({ version: VERSION, instancia: process.env.INSTANCE_ID || os.hostname() });
});

app.use(usuarioOpcional);

app.use('/api/auth', require('./routes/auth'));
app.use('/api/carrito', require('./routes/carrito'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api', require('./routes/publico'));

app.use('/api', (_req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));

// Manejador global de errores (ASVS 16.5.1): el detalle técnico queda solo en el
// log del servidor; el cliente recibe un mensaje genérico sin trazas, consultas
// SQL, nombres de tablas ni credenciales.
app.use((err, req, res, _next) => {
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'La imagen supera 2 MB' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Solicitud demasiado grande' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON no válido' });
  if (err.code === '23503') return res.status(409).json({ error: 'El registro está relacionado con otros datos' });
  if (err.code === '23505') return res.status(409).json({ error: 'Registro duplicado' });
  const ref = Math.random().toString(36).slice(2, 10);
  log.error('error_no_controlado', { ref, ruta: req.originalUrl, metodo: req.method, codigo: err.code, tipo: err.name });
  res.status(500).json({ error: 'Ocurrió un error interno. Intente nuevamente más tarde.', ref });
});

module.exports = app;
