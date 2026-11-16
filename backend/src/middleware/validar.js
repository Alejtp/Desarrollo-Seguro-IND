const { z } = require('zod');

// Valida req.body / req.params / req.query con un esquema zod.
// Todo lo que no está en el esquema se descarta (no hay mass-assignment).
function validar(esquemas) {
  return (req, res, next) => {
    for (const parte of ['params', 'query', 'body']) {
      if (!esquemas[parte]) continue;
      const r = esquemas[parte].safeParse(req[parte] ?? {});
      if (!r.success) {
        return res.status(400).json({
          error: 'Datos no válidos',
          detalles: r.error.issues.map((i) => ({ campo: i.path.join('.'), mensaje: i.message })),
        });
      }
      req[parte === 'query' ? 'consulta' : parte] = r.data;
    }
    next();
  };
}

const id = z.coerce.number().int().positive();
const paramsId = z.object({ id });

// Texto opcional: '' -> null, recorta espacios.
const textoOpc = (max) =>
  z.preprocess(
    (v) => (typeof v === 'string' ? (v.trim() === '' ? null : v.trim()) : v),
    z.string().max(max).nullable().optional()
  );
const texto = (max) => z.string().trim().min(1, 'Obligatorio').max(max);

module.exports = { validar, z, id, paramsId, textoOpc, texto };
