const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const config = require('./config');

const pool = new Pool(config.db);

pool.on('error', (err) => {
  console.error('[db] error inesperado en el pool:', err.message);
});

const query = (texto, params) => pool.query(texto, params);

async function esperarBD(intentos = 30) {
  for (let i = 1; i <= intentos; i++) {
    try {
      await pool.query('SELECT 1');
      return;
    } catch (err) {
      console.log(`[db] esperando a PostgreSQL (${i}/${intentos}): ${err.code || err.message}`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  throw new Error('No fue posible conectar con PostgreSQL');
}

// Aplica db/init.sql si la base está vacía. Se usa un advisory lock para que,
// cuando el Auto Scaling Group levanta varias instancias a la vez contra la
// misma RDS, solo una ejecute la migración.
async function migrar() {
  const cliente = await pool.connect();
  try {
    await cliente.query('SELECT pg_advisory_lock(424242)');
    const { rows } = await cliente.query("SELECT to_regclass('public.restaurantes') AS t");
    if (!rows[0].t) {
      // En Docker el script se copia a /app/sql; en desarrollo se usa db/init.sql del repo.
      const candidatos = [
        process.env.INIT_SQL_PATH,
        path.join(__dirname, '..', 'sql', 'init.sql'),
        path.join(__dirname, '..', '..', 'db', 'init.sql'),
      ].filter(Boolean);
      const archivo = candidatos.find((c) => fs.existsSync(c));
      if (!archivo) throw new Error('No se encontró init.sql');
      const sql = fs.readFileSync(archivo, 'utf8');
      console.log('[db] base vacía: aplicando', archivo);
      await cliente.query(sql);
    }
  } finally {
    await cliente.query('SELECT pg_advisory_unlock(424242)').catch(() => {});
    cliente.release();
  }
}

// Crea el usuario administrador a partir de ADMIN_EMAIL / ADMIN_PASSWORD
// si todavía no existe. La contraseña se guarda únicamente como hash bcrypt.
async function asegurarAdmin() {
  const { email, password, nombre } = config.admin;
  if (!email || !password) {
    console.warn('[db] ADMIN_EMAIL/ADMIN_PASSWORD no definidos: no se crea administrador');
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
