const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const os = require('os');
const config = require('./config');
const db = require('./db');
const { usuarioOpcional } = require('./middleware/auth');

const app = express();

// Detrás de Nginx + ALB + Cloudflare: confiar en X-Forwarded-For para
// obtener la IP real (rate limit) y en X-Forwarded-Proto.
app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS || 3));
app.disable('x-powered-by');

app.use(helmet());
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
app.use(morgan(config.produccion ? 'combined' : 'dev'));
app.use(
  '/api',
  rateLimit({ windowMs: 60 * 1000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false })
);
app.use(usuarioOpcional);

// Health check: lo usan Docker y el Target Group del Load Balancer.
// Devuelve el hostname para comprobar el balanceo entre instancias.
app.get('/api/health', async (_req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ estado: 'ok', instancia: process.env.INSTANCE_ID || os.hostname() });
  } catch {
    res.status(503).json({ estado: 'sin-bd' });
  }
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/carrito', require('./routes/carrito'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api', require('./routes/publico'));

app.use('/api', (_req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));

// Manejador de errores: registra el detalle en el log del servidor y responde
// un mensaje genérico (equivalente a la corrección VUL-05 del proyecto PHP).
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'La imagen supera 2 MB' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Solicitud demasiado grande' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON no válido' });
  if (err.code === '23503') return res.status(409).json({ error: 'El registro está relacionado con otros datos' });
  if (err.code === '23505') return res.status(409).json({ error: 'Registro duplicado' });
  console.error('[api] error no controlado:', err.message);
  res.status(500).json({ error: 'Ocurrió un error interno. Intente nuevamente más tarde.' });
});

async function iniciar() {
  await db.esperarBD();
  if (config.autoMigrar) await db.migrar();
  await db.asegurarAdmin();
  const server = app.listen(config.puerto, () => console.log(`[api] escuchando en :${config.puerto}`));
  const cerrar = () => server.close(() => db.pool.end().then(() => process.exit(0)));
  process.on('SIGTERM', cerrar);
  process.on('SIGINT', cerrar);
}

iniciar().catch((e) => {
  console.error('[api] no se pudo iniciar:', e.message);
  process.exit(1);
});
