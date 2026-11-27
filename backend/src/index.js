// Punto de entrada del servidor: espera la BD, aplica migraciones, crea el
// administrador inicial y abre el puerto.
const config = require('./config');
const db = require('./db');
const log = require('./logger');
const app = require('./app');

async function iniciar() {
  await db.esperarBD();
  if (config.autoMigrar) await db.migrar();
  await db.asegurarAdmin();
  const server = app.listen(config.puerto, () =>
    log.info('api_iniciada', { puerto: config.puerto, version: process.env.APP_VERSION || 'dev' })
  );
  const cerrar = () => server.close(() => db.pool.end().then(() => process.exit(0)));
  process.on('SIGTERM', cerrar);
  process.on('SIGINT', cerrar);
}

iniciar().catch((e) => {
  log.error('api_no_inicia', { mensaje: e.message });
  process.exit(1);
});
