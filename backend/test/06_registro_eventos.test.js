// ASVS 16.3.1 - Registro de intentos de autenticación exitosos y fallidos.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { request, app, prepararBD, CUENTAS, evidencia, cerrar } = require('./helpers');
const log = require('../src/logger');

before(prepararBD);
after(() => { log._setSalida((l) => process.stdout.write(l + '\n')); return cerrar(); });

test('ASVS 16.3.1 - login exitoso y fallido quedan registrados sin secretos', async () => {
  const registros = [];
  log._setSalida((l) => registros.push(l));

  await request(app).post('/api/auth/login').send(CUENTAS.cliente1);
  await request(app).post('/api/auth/login').send({ email: CUENTAS.cliente1.email, password: 'ClaveEquivocada!' });

  const eventos = registros.map((l) => JSON.parse(l)).filter((e) => e.evento === 'login');
  evidencia('16.3.1-registro', { extracto: eventos });

  assert.equal(eventos.length, 2);
  const [ok, fallo] = eventos;
  for (const e of eventos) {
    assert.ok(!Number.isNaN(Date.parse(e.ts)), 'debe tener fecha');
    assert.equal(e.usuario, 'c***@prueba.cl', 'el correo debe ir anonimizado');
  }
  assert.equal(ok.resultado, 'exitoso');
  assert.equal(fallo.resultado, 'fallido');
  assert.equal(fallo.motivo, 'clave_incorrecta');
  const texto = registros.join('\n');
  for (const secreto of [CUENTAS.cliente1.password, 'ClaveEquivocada!', 'cliente1@prueba.cl', 'pnk_token', '$2b$']) {
    assert.ok(!texto.includes(secreto), `el registro no debe contener "${secreto}"`);
  }
});
