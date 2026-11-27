const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const config = require('./config');
const log = require('./logger');

const pool = new Pool(config.db);

pool.on('error', (err) => {
  log.error('db_pool_error', { codigo: err.code });
});

// Se llama a pool.query en cada invocación (no se guarda la referencia),
// lo que permite simular fallos de la base de datos en las pruebas.
const query = (texto, params) => pool.query(texto, params);

async function esperarBD(intentos = 30) {
  for (let i = 1; i <= intentos; i++) {
    try {
      await pool.query('SELECT 1');
      return;
    } catch (err) {
      log.info('db_esperando', { intento: i, de: intentos, codigo: err.code });
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  throw new Error('No fue posible conectar con PostgreSQL');
}

// ---------------------------------------------------------------- migraciones
// Los archivos db/migraciones/NNN_nombre.sql se aplican en orden, una sola vez,
// dentro de una transacción. La tabla schema_migraciones registra cuáles se
// aplicaron. Un advisory lock evita que dos instancias del Auto Scaling Group
// migren la misma RDS al mismo tiempo.
function carpetaMigraciones() {
  const candidatos = [
    process.env.MIGRACIONES_DIR,
    path.join(__dirname, '..', 'migraciones'), // imagen Docker
    path.join(__dirname, '..', '..', 'db', 'migraciones'), // repositorio
  ].filter(Boolean);
  const dir = candidatos.find((c) => fs.existsSync(c));
  if (!dir) throw new Error('No se encontró la carpeta de migraciones');
  return dir;
}

async function migrar() {
  const dir = carpetaMigraciones();
  const archivos = fs.readdirSync(dir).filter((f) => /^\d{3}_.+\.sql$/.test(f)).sort();
  const c = await pool.connect();
  try {
    await c.query('SELECT pg_advisory_lock(424242)');
    await c.query(`CREATE TABLE IF NOT EXISTS schema_migraciones (
                     version VARCHAR(100) PRIMARY KEY,
                     aplicada TIMESTAMPTZ NOT NULL DEFAULT now())`);
    // Bases creadas con el init.sql anterior (sin control de migraciones).
    const previa = await c.query("SELECT to_regclass('public.restaurantes') AS t");
    const registradas = await c.query('SELECT version FROM schema_migraciones');
    if (previa.rows[0].t && registradas.rowCount === 0) {
      await c.query("INSERT INTO schema_migraciones (version) VALUES ('001_esquema_inicial.sql')");
    }
    const aplicadas = new Set((await c.query('SELECT version FROM schema_migraciones')).rows.map((r) => r.version));
    for (const archivo of archivos) {
      if (aplicadas.has(archivo)) continue;
      const sql = fs.readFileSync(path.join(dir, archivo), 'utf8');
      await c.query('BEGIN');
      try {
        await c.query(sql);
        await c.query('INSERT INTO schema_migraciones (version) VALUES ($1)', [archivo]);
        await c.query('COMMIT');
        log.info('migracion_aplicada', { version: archivo });
      } catch (e) {
        await c.query('ROLLBACK');
        throw e;
      }
    }
  } finally {
    await c.query('SELECT pg_advisory_unlock(424242)').catch(() => {});
    c.release();
  }
}

// Crea el usuario administrador a partir de ADMIN_EMAIL / ADMIN_PASSWORD
// si todavía no existe. La contraseña se guarda únicamente como hash bcrypt.
async function asegurarAdmin() {
  const { email, password, nombre } = config.admin;
  if (!email || !password) {
    log.info('admin_no_configurado');
    return;
  }
  const hash = await bcrypt.hash(password, 12);
  await pool.query(
    `INSERT INTO usuarios (nombre, email, password_hash, rol)
     VALUES ($1, $2, $3, 'admin')
     ON CONFLICT (email) DO NOTHING`,
    [nombre, email.toLowerCase(), hash]
  );
}

module.exports = { pool, query, esperarBD, migrar, asegurarAdmin };
