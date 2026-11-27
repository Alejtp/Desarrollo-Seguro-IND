const express = require('express');
const { query } = require('../db');
const { validar, z, paramsId } = require('../middleware/validar');
const { requiereSesion } = require('../middleware/auth');

const router = express.Router();

// Listado de restaurantes activos (portada), con búsqueda opcional por nombre.
// ASVS 1.2.4: el texto buscado viaja como parámetro ($1) y nunca se concatena
// en el SQL, por eso un nombre con apóstrofo (p. ej. "d'Armando") es un valor
// legítimo y no rompe la consulta.
const qBusqueda = z.object({ q: z.string().trim().max(100).optional() });

router.get('/restaurantes', validar({ query: qBusqueda }), async (req, res, next) => {
  try {
    const q = req.consulta.q || null;
    const { rows } = await query(
      `SELECT r.id, r.nombre, r.foto, r.fono, r.email, d.calle, d.numero, d.comuna, d.region
         FROM restaurantes r JOIN direcciones d ON d.id = r.direcciones_id
        WHERE r.eliminado IS NULL
          AND ($1::text IS NULL OR r.nombre ILIKE '%' || $1 || '%')
        ORDER BY r.nombre`,
      [q]
    );
    res.json(rows);
  } catch (e) { next(e); }
});

router.get('/restaurantes/:id', validar({ params: paramsId }), async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT r.id, r.nombre, r.foto, r.fono, r.email, d.calle, d.numero, d.comuna, d.region
         FROM restaurantes r JOIN direcciones d ON d.id = r.direcciones_id
        WHERE r.id = $1 AND r.eliminado IS NULL`,
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Restaurante no encontrado' });
    res.json(rows[0]);
  } catch (e) { next(e); }
});

// Carta completa del restaurante: destacados + cartas > categorías > ítems.
// Reemplaza las consultas que hacía index.php (todas parametrizadas).
router.get('/restaurantes/:id/menu', validar({ params: paramsId }), async (req, res, next) => {
  try {
    const rid = req.params.id;
    const cartas = await query(
      `SELECT id, nombre FROM cartas
        WHERE restaurantes_id = $1 AND visible AND eliminada IS NULL
        ORDER BY orden NULLS LAST, id`,
      [rid]
    );
    const categorias = await query(
      `SELECT c.id, c.nombre, c.cartas_id FROM categorias c
         JOIN cartas ca ON ca.id = c.cartas_id
        WHERE ca.restaurantes_id = $1 AND c.visible AND c.eliminado IS NULL
        ORDER BY c.orden NULLS LAST, c.id`,
      [rid]
    );
    const items = await query(
      `SELECT i.id, i.nombre, i.descripcion, i.observaciones, i.tiempo, i.puntuacion,
              i.precio, i.foto, i.destacado, i.categorias_id
         FROM items i
         JOIN categorias c ON c.id = i.categorias_id
         JOIN cartas ca ON ca.id = c.cartas_id
        WHERE ca.restaurantes_id = $1 AND ca.eliminada IS NULL AND ca.visible
          AND c.visible AND c.eliminado IS NULL
          AND i.visible AND i.eliminado IS NULL
        ORDER BY i.orden NULLS LAST, i.id`,
      [rid]
    );
    const porCategoria = new Map();
    for (const it of items.rows) {
      if (!porCategoria.has(it.categorias_id)) porCategoria.set(it.categorias_id, []);
      porCategoria.get(it.categorias_id).push(it);
    }
    res.json({
      destacados: items.rows.filter((i) => i.destacado),
      cartas: cartas.rows.map((ca) => ({
        ...ca,
        categorias: categorias.rows
          .filter((c) => c.cartas_id === ca.id)
          .map((c) => ({ id: c.id, nombre: c.nombre, items: porCategoria.get(c.id) || [] })),
      })),
    });
  } catch (e) { next(e); }
});

router.get('/restaurantes/:id/comentarios', validar({ params: paramsId }), async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT id, usuario, comentario, creado FROM comentarios
        WHERE restaurante_id = $1 ORDER BY creado DESC LIMIT 100`,
      [req.params.id]
    );
    res.json(rows);
  } catch (e) { next(e); }
});

// El autor sale del token, nunca del cuerpo de la petición (igual que la corrección VUL-09).
router.post(
  '/restaurantes/:id/comentarios',
  requiereSesion,
  validar({ params: paramsId, body: z.object({ comentario: z.string().trim().min(1).max(1000) }) }),
  async (req, res, next) => {
    try {
      const existe = await query('SELECT 1 FROM restaurantes WHERE id=$1 AND eliminado IS NULL', [req.params.id]);
      if (!existe.rowCount) return res.status(404).json({ error: 'Restaurante no encontrado' });
      const { rows } = await query(
        `INSERT INTO comentarios (usuario_id, usuario, comentario, restaurante_id)
         VALUES ($1, $2, $3, $4) RETURNING id, usuario, comentario, creado`,
        [req.usuario.id, req.usuario.nombre, req.body.comentario, req.params.id]
      );
      res.status(201).json(rows[0]);
    } catch (e) { next(e); }
  }
);

// Imágenes subidas desde el panel admin (guardadas en la BD).
router.get('/imagenes/:id', validar({ params: paramsId }), async (req, res, next) => {
  try {
    const { rows } = await query('SELECT mime, datos FROM imagenes WHERE id = $1', [req.params.id]);
    if (!rows[0]) return res.status(404).end();
    res.set('Content-Type', rows[0].mime);
    res.set('Cache-Control', 'public, max-age=86400, immutable');
    res.send(rows[0].datos);
  } catch (e) { next(e); }
});

module.exports = router;
