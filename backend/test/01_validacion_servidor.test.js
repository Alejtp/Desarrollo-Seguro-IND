// ASVS 2.2.2 - Validación de entrada en el servidor (capa de confianza).
// Operación: POST /api/admin/items. Regla: puntuación entera entre 0 y 5,
// precio entero >= 0. El valor fuera de rango debe rechazarse y NO guardarse.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { db, prepararBD, sesion, evidencia, cerrar } = require('./helpers');

let admin;
before(async () => { await prepararBD(); admin = await sesion('admin'); });
after(cerrar);

test('ASVS 2.2.2 - acepta un ítem con valores dentro del rango', async () => {
  const datos = { nombre: 'Prueba rango válido', precio: 3990, puntuacion: 5, categorias_id: 3 };
  const r = await admin.post('/api/admin/items').send(datos);
  evidencia('2.2.2-permitido', { peticion: datos, estado: r.status, respuesta: r.body });
  assert.equal(r.status, 201);
  assert.equal(r.body.puntuacion, 5);
});

test('ASVS 2.2.2 - rechaza puntuación fuera de rango (9) y no la guarda', async () => {
  const datos = { nombre: 'Prueba fuera de rango', precio: 3990, puntuacion: 9, categorias_id: 3 };
  const r = await admin.post('/api/admin/items').send(datos);
  const { rows } = await db.pool.query('SELECT count(*)::int AS n FROM items WHERE nombre = $1', [datos.nombre]);
  evidencia('2.2.2-rechazado', { peticion: datos, estado: r.status, respuesta: r.body, filas_guardadas: rows[0].n });
  assert.equal(r.status, 400);
  assert.equal(r.body.error, 'Datos no válidos');
  assert.equal(rows[0].n, 0, 'el dato rechazado no debe quedar en la BD');
});

test('ASVS 2.2.2 - rechaza precio negativo', async () => {
  const r = await admin.post('/api/admin/items').send({ nombre: 'Precio negativo', precio: -100, categorias_id: 3 });
  assert.equal(r.status, 400);
});
