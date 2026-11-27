// ASVS 1.2.4 - Consultas parametrizadas.
// Consulta real: GET /api/restaurantes?q=  (src/routes/publico.js) usa $1.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { request, app, prepararBD, sesion, evidencia, cerrar } = require('./helpers');

before(async () => {
  await prepararBD();
  const admin = await sesion('admin');
  const r = await admin.post('/api/admin/restaurantes').send({
    rut: '76543210-K', nombre: "La Pica d'Armando", fono: '512111222', calle: "O'Higgins", numero: '123', comuna: 'La Serena',
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
});
after(cerrar);

test("ASVS 1.2.4 - búsqueda con apóstrofo legítimo (d'Armando) funciona", async () => {
  const r = await request(app).get('/api/restaurantes').query({ q: "d'Armando" });
  evidencia('1.2.4-apostrofo', { peticion: "GET /api/restaurantes?q=d'Armando", estado: r.status, respuesta: r.body });
  assert.equal(r.status, 200);
  assert.equal(r.body.length, 1);
  assert.equal(r.body[0].nombre, "La Pica d'Armando");
  assert.equal(r.body[0].calle, "O'Higgins");
});

test('ASVS 1.2.4 - una inyección SQL se trata como texto y no devuelve todo', async () => {
  const r = await request(app).get('/api/restaurantes').query({ q: "' OR '1'='1" });
  evidencia('1.2.4-inyeccion', { peticion: "GET /api/restaurantes?q=' OR '1'='1", estado: r.status, respuesta: r.body });
  assert.equal(r.status, 200);
  assert.equal(r.body.length, 0);
});
