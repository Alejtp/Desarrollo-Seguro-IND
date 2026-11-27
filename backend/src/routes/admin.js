// Panel de administración: CRUD de restaurantes, cartas, categorías, ítems,
// usuarios y moderación de comentarios. Todas las rutas exigen rol "admin".
const express = require('express');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const { pool, query } = require('../db');
const { validar, z, id, paramsId, textoOpc, texto } = require('../middleware/validar');
const { requiereAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(requiereAdmin);

const bool = z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean());
const enteroOpc = z.preprocess(
  (v) => (v === '' || v === null || v === undefined ? null : v),
  z.coerce.number().int().min(0).max(1_000_000_000).nullable()
);

// ---------------------------------------------------------------- resumen
router.get('/resumen', async (_req, res, next) => {
  try {
    const { rows } = await query(`
      SELECT (SELECT count(*) FROM restaurantes WHERE eliminado IS NULL)::int AS restaurantes,
             (SELECT count(*) FROM cartas WHERE eliminada IS NULL)::int       AS cartas,
             (SELECT count(*) FROM categorias WHERE eliminado IS NULL)::int   AS categorias,
             (SELECT count(*) FROM items WHERE eliminado IS NULL)::int        AS items,
             (SELECT count(*) FROM usuarios WHERE activo)::int                AS usuarios,
             (SELECT count(*) FROM comentarios)::int                          AS comentarios`);
    res.json(rows[0]);
  } catch (e) { next(e); }
});

// ----------------------------------------------------------- CRUD genérico
// Construye las rutas a partir de una lista blanca de columnas: solo esas
// columnas pueden escribirse y siempre como parámetros ($1, $2...).
function crud({ ruta, tabla, campos, filtro, colEliminado, colActualizado, orden }) {
  const esquema = z.object(campos);

  router.get(`/${ruta}`, async (req, res, next) => {
    try {
      const params = [];
      let where = `WHERE ${colEliminado} IS NULL`;
      if (filtro && req.query[filtro.param] !== undefined) {
        const valor = id.safeParse(req.query[filtro.param]);
        if (!valor.success) return res.status(400).json({ error: `Parámetro ${filtro.param} no válido` });
        params.push(valor.data);
        where += ` AND ${filtro.columna} = $1`;
      }
      const { rows } = await query(`SELECT * FROM ${tabla} ${where} ORDER BY ${orden}`, params);
      res.json(rows);
    } catch (e) { next(e); }
  });

  router.post(`/${ruta}`, validar({ body: esquema }), async (req, res, next) => {
    try {
      const cols = Object.keys(req.body);
      const vals = Object.values(req.body);
      const { rows } = await query(
        `INSERT INTO ${tabla} (${cols.join(',')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')}) RETURNING *`,
        vals
      );
      res.status(201).json(rows[0]);
    } catch (e) { next(e); }
  });

  router.put(`/${ruta}/:id`, validar({ params: paramsId, body: esquema.partial() }), async (req, res, next) => {
    try {
      const cols = Object.keys(req.body);
      if (!cols.length) return res.status(400).json({ error: 'Sin cambios' });
      const sets = cols.map((c, i) => `${c} = $${i + 1}`).join(', ');
      const { rows } = await query(
        `UPDATE ${tabla} SET ${sets}, ${colActualizado} = now()
          WHERE id = $${cols.length + 1} AND ${colEliminado} IS NULL RETURNING *`,
        [...Object.values(req.body), req.params.id]
      );
      if (!rows[0]) return res.status(404).json({ error: 'No encontrado' });
      res.json(rows[0]);
    } catch (e) { next(e); }
  });

  // Borrado lógico, como en el modelo original (columna eliminado/eliminada).
  router.delete(`/${ruta}/:id`, validar({ params: paramsId }), async (req, res, next) => {
    try {
      const r = await query(
        `UPDATE ${tabla} SET ${colEliminado} = now() WHERE id = $1 AND ${colEliminado} IS NULL`,
        [req.params.id]
      );
      if (!r.rowCount) return res.status(404).json({ error: 'No encontrado' });
      res.json({ ok: true });
    } catch (e) { next(e); }
  });
}

crud({
  ruta: 'cartas',
  tabla: 'cartas',
  campos: { nombre: texto(45), orden: enteroOpc.optional(), visible: bool.optional(), foto: textoOpc(200), restaurantes_id: id },
  filtro: { param: 'restaurante', columna: 'restaurantes_id' },
  colEliminado: 'eliminada',
  colActualizado: 'actualizada',
  orden: 'orden NULLS LAST, id',
});

crud({
  ruta: 'categorias',
  tabla: 'categorias',
  campos: { nombre: texto(100), orden: enteroOpc.optional(), visible: bool.optional(), foto: textoOpc(200), cartas_id: id },
  filtro: { param: 'carta', columna: 'cartas_id' },
  colEliminado: 'eliminado',
  colActualizado: 'actualizado',
  orden: 'orden NULLS LAST, id',
});

crud({
  ruta: 'items',
  tabla: 'items',
  campos: {
    nombre: texto(100),
    descripcion: textoOpc(300),
    tiempo: textoOpc(100),
    observaciones: textoOpc(300),
    precio: enteroOpc.optional(),
    visible: bool.optional(),
    destacado: bool.optional(),
    puntuacion: z.coerce.number().int().min(0).max(5).optional(),
    foto: textoOpc(200),
    orden: enteroOpc.optional(),
    categorias_id: id,
  },
  filtro: { param: 'categoria', columna: 'categorias_id' },
  colEliminado: 'eliminado',
  colActualizado: 'actualizado',
  orden: 'orden NULLS LAST, id',
});

// ------------------------------------------------------------ restaurantes
// Un restaurante se edita junto a su dirección (tabla direcciones) en una transacción.
const esquemaRest = z.object({
  rut: z.string().trim().regex(/^[0-9]{1,8}-[0-9kK]$/, 'RUT con formato 12345678-9'),
  nombre: texto(200),
  fono: texto(45),
  email: z.preprocess((v) => (v === '' ? null : v), z.string().trim().email().max(100).nullable().optional()),
  foto: textoOpc(200),
  mapa: textoOpc(200),
  calle: texto(100),
  numero: texto(15),
  comuna: texto(100),
  region: textoOpc(100),
});

const SELECT_REST = `SELECT r.*, d.calle, d.numero, d.comuna, d.region
                       FROM restaurantes r JOIN direcciones d ON d.id = r.direcciones_id`;

router.get('/restaurantes', async (_req, res, next) => {
  try {
    const { rows } = await query(`${SELECT_REST} WHERE r.eliminado IS NULL ORDER BY r.id`);
    res.json(rows);
  } catch (e) { next(e); }
});

router.post('/restaurantes', validar({ body: esquemaRest }), async (req, res, next) => {
  const c = await pool.connect();
  try {
    const b = req.body;
    await c.query('BEGIN');
    const d = await c.query(
      'INSERT INTO direcciones (calle, numero, comuna, region) VALUES ($1,$2,$3,$4) RETURNING id',
      [b.calle, b.numero, b.comuna, b.region ?? null]
    );
    const r = await c.query(
      `INSERT INTO restaurantes (rut, nombre, fono, email, foto, mapa, direcciones_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [b.rut, b.nombre, b.fono, b.email ?? null, b.foto ?? null, b.mapa ?? null, d.rows[0].id]
    );
    await c.query('COMMIT');
    const { rows } = await query(`${SELECT_REST} WHERE r.id = $1`, [r.rows[0].id]);
    res.status(201).json(rows[0]);
  } catch (e) {
    await c.query('ROLLBACK');
    next(e);
  } finally {
    c.release();
  }
});

router.put('/restaurantes/:id', validar({ params: paramsId, body: esquemaRest }), async (req, res, next) => {
  const c = await pool.connect();
  try {
    const b = req.body;
    await c.query('BEGIN');
    const r = await c.query(
      `UPDATE restaurantes SET rut=$1, nombre=$2, fono=$3, email=$4, foto=$5, mapa=$6, actualizado=now()
        WHERE id=$7 AND eliminado IS NULL RETURNING direcciones_id`,
      [b.rut, b.nombre, b.fono, b.email ?? null, b.foto ?? null, b.mapa ?? null, req.params.id]
    );
    if (!r.rows[0]) {
      await c.query('ROLLBACK');
      return res.status(404).json({ error: 'No encontrado' });
    }
    await c.query(
      'UPDATE direcciones SET calle=$1, numero=$2, comuna=$3, region=$4, actualizado=now() WHERE id=$5',
      [b.calle, b.numero, b.comuna, b.region ?? null, r.rows[0].direcciones_id]
    );
    await c.query('COMMIT');
    const { rows } = await query(`${SELECT_REST} WHERE r.id = $1`, [req.params.id]);
    res.json(rows[0]);
  } catch (e) {
    await c.query('ROLLBACK');
    next(e);
  } finally {
    c.release();
  }
});

router.delete('/restaurantes/:id', validar({ params: paramsId }), async (req, res, next) => {
  try {
    const r = await query('UPDATE restaurantes SET eliminado = now() WHERE id=$1 AND eliminado IS NULL', [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: 'No encontrado' });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// ---------------------------------------------------------------- usuarios
const esquemaUsuario = z.object({
  nombre: texto(255),
  email: z.string().trim().toLowerCase().email().max(255),
  rol: z.enum(['admin', 'cliente']),
  activo: bool.optional(),
  password: z.string().min(8, 'Mínimo 8 caracteres').max(200).optional(),
});

router.get('/usuarios', async (_req, res, next) => {
  try {
    // Nunca se devuelve password_hash.
    const { rows } = await query('SELECT id, nombre, email, rol, activo, creado FROM usuarios ORDER BY id');
    res.json(rows);
  } catch (e) { next(e); }
});

router.post('/usuarios', validar({ body: esquemaUsuario.required({ password: true }) }), async (req, res, next) => {
  try {
    const b = req.body;
    const hash = await bcrypt.hash(b.password, 12);
    const { rows } = await query(
      `INSERT INTO usuarios (nombre, email, password_hash, rol, activo) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (email) DO NOTHING RETURNING id, nombre, email, rol, activo, creado`,
      [b.nombre, b.email, hash, b.rol, b.activo ?? true]
    );
    if (!rows[0]) return res.status(409).json({ error: 'El correo ya está registrado' });
    res.status(201).json(rows[0]);
  } catch (e) { next(e); }
});

router.put('/usuarios/:id', validar({ params: paramsId, body: esquemaUsuario }), async (req, res, next) => {
  try {
    const b = req.body;
    if (req.params.id === req.usuario.id && (b.rol !== 'admin' || b.activo === false)) {
      return res.status(400).json({ error: 'No puede quitarse a sí mismo el rol de administrador' });
    }
    const hash = b.password ? await bcrypt.hash(b.password, 12) : null;
    const { rows } = await query(
      `UPDATE usuarios SET nombre=$1, email=$2, rol=$3, activo=COALESCE($4, activo),
              password_hash=COALESCE($5, password_hash)
        WHERE id=$6 RETURNING id, nombre, email, rol, activo, creado`,
      [b.nombre, b.email, b.rol, b.activo ?? null, hash, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'No encontrado' });
    // Cambiar rol, contraseña o desactivar invalida las sesiones abiertas del usuario.
    if (hash || b.activo === false) {
      await query('UPDATE sesiones SET revocada = now() WHERE usuario_id = $1 AND revocada IS NULL', [req.params.id]);
    }
    res.json(rows[0]);
  } catch (e) { next(e); }
});

// Desactivar (no se borra para conservar la autoría de comentarios).
router.delete('/usuarios/:id', validar({ params: paramsId }), async (req, res, next) => {
  try {
    if (req.params.id === req.usuario.id) return res.status(400).json({ error: 'No puede desactivarse a sí mismo' });
    await query('UPDATE usuarios SET activo = FALSE WHERE id = $1', [req.params.id]);
    await query('UPDATE sesiones SET revocada = now() WHERE usuario_id = $1 AND revocada IS NULL', [req.params.id]);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// ------------------------------------------------------------- comentarios
router.get('/comentarios', async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT co.id, co.usuario, co.comentario, co.creado, r.nombre AS restaurante
         FROM comentarios co JOIN restaurantes r ON r.id = co.restaurante_id
        ORDER BY co.creado DESC LIMIT 500`
    );
    res.json(rows);
  } catch (e) { next(e); }
});

router.delete('/comentarios/:id', validar({ params: paramsId }), async (req, res, next) => {
  try {
    await query('DELETE FROM comentarios WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// ---------------------------------------------------------------- imágenes
// Subida con límite de tamaño, lista blanca de tipos y verificación de la
// firma real del archivo (no basta con la extensión ni el Content-Type).
const subida = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } });

function detectarMime(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length > 12 && buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'image/webp';
  return null;
}

router.post('/imagenes', subida.single('imagen'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Debe adjuntar una imagen' });
    const mime = detectarMime(req.file.buffer);
    if (!mime) return res.status(415).json({ error: 'Solo se permiten imágenes JPG, PNG o WEBP' });
    const { rows } = await query('INSERT INTO imagenes (mime, datos) VALUES ($1, $2) RETURNING id', [mime, req.file.buffer]);
    res.status(201).json({ url: `/api/imagenes/${rows[0].id}` });
  } catch (e) { next(e); }
});

module.exports = router;
