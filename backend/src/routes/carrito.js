// Carrito ("Productos Seleccionados"). En PHP vivía en $_SESSION; aquí se guarda
// en PostgreSQL por usuario para que funcione con varias instancias detrás del
// Load Balancer (las sesiones en memoria se perderían al cambiar de instancia).
const express = require('express');
const { query } = require('../db');
const { validar, z, id, paramsId } = require('../middleware/validar');
const { requiereSesion } = require('../middleware/auth');

const router = express.Router();
router.use(requiereSesion);

const qRest = z.object({ restaurante: id });

router.get('/', validar({ query: qRest }), async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT ci.id, i.id AS item_id, i.nombre, i.precio
         FROM carrito_items ci JOIN items i ON i.id = ci.item_id
        WHERE ci.usuario_id = $1 AND ci.restaurante_id = $2
        ORDER BY ci.id`,
      [req.usuario.id, req.consulta.restaurante]
    );
    const total = rows.reduce((s, r) => s + (r.precio || 0), 0);
    res.json({ items: rows, total });
  } catch (e) { next(e); }
});

// Solo recibe el id del ítem: nombre y precio se leen de la BD (no del navegador).
router.post('/', validar({ body: z.object({ itemId: id }) }), async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT i.id, ca.restaurantes_id AS rid
         FROM items i JOIN categorias c ON c.id = i.categorias_id
         JOIN cartas ca ON ca.id = c.cartas_id
        WHERE i.id = $1 AND i.eliminado IS NULL AND i.visible`,
      [req.body.itemId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Producto no encontrado' });
    const ins = await query(
      'INSERT INTO carrito_items (usuario_id, restaurante_id, item_id) VALUES ($1,$2,$3) RETURNING id',
      [req.usuario.id, rows[0].rid, rows[0].id]
    );
    res.status(201).json({ ok: true, id: ins.rows[0].id });
  } catch (e) { next(e); }
});

// Autorización a nivel de registro (ASVS V8): la condición usuario_id = <usuario
// de la sesión> va en la propia consulta. Si la línea es de otra cuenta se
// responde 404, igual que si no existiera, para no revelar registros ajenos.
router.get('/:id', validar({ params: paramsId }), async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT ci.id, ci.restaurante_id, r.nombre AS restaurante, ci.creado,
              i.id AS item_id, i.nombre, i.precio
         FROM carrito_items ci
         JOIN items i ON i.id = ci.item_id
         JOIN restaurantes r ON r.id = ci.restaurante_id
        WHERE ci.id = $1 AND ci.usuario_id = $2`,
      [req.params.id, req.usuario.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'No encontrado' });
    res.json(rows[0]);
  } catch (e) { next(e); }
});

router.delete('/:id', validar({ params: paramsId }), async (req, res, next) => {
  try {
    const r = await query('DELETE FROM carrito_items WHERE id = $1 AND usuario_id = $2', [req.params.id, req.usuario.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'No encontrado' });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.delete('/', validar({ query: qRest }), async (req, res, next) => {
  try {
    await query('DELETE FROM carrito_items WHERE usuario_id = $1 AND restaurante_id = $2', [
      req.usuario.id,
      req.consulta.restaurante,
    ]);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

module.exports = router;
