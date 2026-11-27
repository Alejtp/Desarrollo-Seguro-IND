// ASVS V8 (8.2.2 - autorización a nivel de datos / IDOR, 8.2.1 - por función).
// Dos clientes del mismo rol: cada uno solo accede a sus líneas de carrito.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { db, prepararBD, sesion, evidencia, cerrar } = require('./helpers');

let c1, c2, lineaC1;
before(async () => {
  await prepararBD();
  c1 = await sesion('cliente1');
  c2 = await sesion('cliente2');
  const r = await c1.post('/api/carrito').send({ itemId: 5 });
  assert.equal(r.status, 201);
  lineaC1 = r.body.id;
});
after(cerrar);

test('ASVS 8.2.2 - cliente1 accede a su propio registro', async () => {
  const r = await c1.get(`/api/carrito/${lineaC1}`);
  evidencia('V8-propio', { peticion: `cliente1 GET /api/carrito/${lineaC1}`, estado: r.status, respuesta: r.body });
  assert.equal(r.status, 200);
  assert.equal(r.body.id, lineaC1);
});

test('ASVS 8.2.2 - cliente2 no puede leer ni borrar el registro de cliente1', async () => {
  const leer = await c2.get(`/api/carrito/${lineaC1}`);
  const borrar = await c2.delete(`/api/carrito/${lineaC1}`);
  const { rows } = await db.pool.query('SELECT count(*)::int AS n FROM carrito_items WHERE id = $1', [lineaC1]);
  evidencia('V8-ajeno', {
    leer: { peticion: `cliente2 GET /api/carrito/${lineaC1}`, estado: leer.status, respuesta: leer.body },
    borrar: { peticion: `cliente2 DELETE /api/carrito/${lineaC1}`, estado: borrar.status, respuesta: borrar.body },
    registro_sigue_existiendo: rows[0].n === 1,
  });
  assert.equal(leer.status, 404);
  assert.equal(borrar.status, 404);
  assert.equal(rows[0].n, 1);
});

test('ASVS 8.2.1 - un cliente no puede ejecutar acciones del rol admin', async () => {
  const crear = await c1.post('/api/admin/restaurantes').send({ rut: '1-9', nombre: 'X', fono: '1', calle: 'a', numero: '1', comuna: 'b' });
  const listar = await c1.get('/api/admin/usuarios');
  evidencia('V8-otro-rol', {
    crear: { peticion: 'cliente1 POST /api/admin/restaurantes', estado: crear.status, respuesta: crear.body },
    listar: { peticion: 'cliente1 GET /api/admin/usuarios', estado: listar.status, respuesta: listar.body },
  });
  assert.equal(crear.status, 403);
  assert.equal(listar.status, 403);
});
