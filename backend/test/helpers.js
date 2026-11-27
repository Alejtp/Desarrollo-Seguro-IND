// Utilidades comunes de las pruebas de integración.
// Usan una base PostgreSQL real (variables PG*); en Jenkins es un contenedor
// postgres:16 temporal. La base se recrea desde las migraciones en cada archivo.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'secreto-de-pruebas-solo-para-ci-0123456789abcdef';
process.env.PGHOST = process.env.PGHOST || 'localhost';
process.env.PGPORT = process.env.PGPORT || '5432';
process.env.PGDATABASE = process.env.PGDATABASE || 'pnk_test';
process.env.PGUSER = process.env.PGUSER || 'pnk';
process.env.PGPASSWORD = process.env.PGPASSWORD || 'pnkpass';
process.env.ADMIN_EMAIL = 'admin@prueba.cl';
process.env.ADMIN_PASSWORD = 'Admin-Prueba-2026';
process.env.LOGIN_RATE_LIMIT = '1000';
process.env.API_RATE_LIMIT = '100000';
process.env.TRUST_PROXY_HOPS = '0';

const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const db = require('../src/db');
const app = require('../src/app');

const CUENTAS = {
  admin: { email: 'admin@prueba.cl', password: 'Admin-Prueba-2026' },
  cliente1: { email: 'cliente1@prueba.cl', password: 'Cliente1-2026', nombre: 'Cliente Uno' },
  cliente2: { email: 'cliente2@prueba.cl', password: 'Cliente2-2026', nombre: 'Cliente Dos' },
};

async function prepararBD() {
  await db.pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await db.migrar();
  await db.asegurarAdmin();
  for (const k of ['cliente1', 'cliente2']) {
    const c = CUENTAS[k];
    await db.pool.query(
      "INSERT INTO usuarios (nombre, email, password_hash, rol) VALUES ($1,$2,$3,'cliente')",
      [c.nombre, c.email, await bcrypt.hash(c.password, 4)]
    );
  }
}

// Devuelve un agente (navegador simulado que conserva la cookie) ya autenticado.
async function sesion(cuenta) {
  const agente = request.agent(app);
  const r = await agente.post('/api/auth/login').send(CUENTAS[cuenta]);
  if (r.status !== 200) throw new Error(`login ${cuenta} falló: ${r.status}`);
  return agente;
}

// Guarda la evidencia (petición y respuesta) en reports/evidencia/<nombre>.json
function evidencia(nombre, datos) {
  const dir = path.join(__dirname, '..', 'reports', 'evidencia');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${nombre}.json`), JSON.stringify(datos, null, 2));
}

const cerrar = () => db.pool.end();

module.exports = { app, db, request, CUENTAS, prepararBD, sesion, evidencia, cerrar };
