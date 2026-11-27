// ASVS 16.5.1 - Ante un fallo de acceso a datos, la respuesta es genérica y no
// expone trazas, consultas ni credenciales. Manejador: src/app.js (al final).
const { test, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { request, app, db, prepararBD, evidencia, cerrar } = require('./helpers');
const log = require('../src/logger');

before(prepararBD);
after(cerrar);

const original = db.pool.query.bind(db.pool);
afterEach(() => { db.pool.query = original; log._setSalida((l) => process.stdout.write(l + '\n')); });

function simularCaidaBD() {
  db.pool.query = async () => {
    const e = new Error('connect ECONNREFUSED 10.0.1.25:5432 user=pnkadmin password=SuperSecreta123 at Pool.connect (/app/src/db.js:20)');
    e.code = 'ECONNREFUSED';
    throw e;
  };
}

test('ASVS 16.5.1 - fallo de BD devuelve 500 controlado sin detalles internos', async () => {
  const registros = [];
  log._setSalida((l) => registros.push(l));
  simularCaidaBD();
  const r = await request(app).get('/api/restaurantes');
  const cuerpo = JSON.stringify(r.body);
  evidencia('16.5.1-fallo-bd', { peticion: 'GET /api/restaurantes (BD caída simulada)', estado: r.status, respuesta: r.body, registro_servidor: registros.map((x) => JSON.parse(x)) });
  assert.equal(r.status, 500);
  assert.deepEqual(Object.keys(r.body).sort(), ['error', 'ref']);
  for (const prohibido of ['SuperSecreta123', 'password', 'ECONNREFUSED', '10.0.1.25', 'stack', 'db.js', 'SELECT']) {
    assert.ok(!cuerpo.includes(prohibido), `la respuesta no debe contener "${prohibido}"`);
  }
  // El log del servidor tampoco guarda el mensaje con la credencial.
  assert.ok(!registros.join('').includes('SuperSecreta123'));
  assert.ok(registros.some((l) => l.includes(r.body.ref)), 'el log debe tener la referencia para soporte');
});

test('ASVS 16.5.1 - el health check informa sin-bd sin detalles', async () => {
  simularCaidaBD();
  const r = await request(app).get('/api/health');
  assert.equal(r.status, 503);
  assert.deepEqual(r.body, { estado: 'sin-bd' });
});
