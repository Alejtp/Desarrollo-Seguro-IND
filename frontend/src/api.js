// Cliente HTTP mínimo. La sesión viaja en una cookie httpOnly que el
// navegador envía sola (credentials: 'same-origin'); el frontend nunca ve el token.
export class ApiError extends Error {
  constructor(status, data) {
    super(data?.error || `Error ${status}`);
    this.status = status;
    this.detalles = data?.detalles;
  }
}

async function solicitar(metodo, url, cuerpo) {
  const opciones = { method: metodo, credentials: 'same-origin', headers: {} };
  if (cuerpo instanceof FormData) {
    opciones.body = cuerpo;
  } else if (cuerpo !== undefined) {
    opciones.headers['Content-Type'] = 'application/json';
    opciones.body = JSON.stringify(cuerpo);
  }
  const res = await fetch(`/api${url}`, opciones);
  const tipo = res.headers.get('content-type') || '';
  const data = tipo.includes('application/json') ? await res.json() : null;
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

export const api = {
  get: (u) => solicitar('GET', u),
  post: (u, b) => solicitar('POST', u, b ?? {}),
  put: (u, b) => solicitar('PUT', u, b),
  del: (u) => solicitar('DELETE', u),
};

// Equivalente a moneda_chilena() de setup.php
export function monedaChilena(n) {
  return '$ ' + Number(n || 0).toLocaleString('es-CL', { maximumFractionDigits: 0 });
}

const COMODIN_PRODUCTO = '/imagenes/producto.jpg';
export const COMODIN_EMPRESA = '/img/logo_empresa_comodin.png';

// Resuelve la ruta de una foto: las del sitio original están en
// /imagenes/cod<idRestaurante>/<archivo>; las subidas desde el panel admin
// se sirven desde /api/imagenes/<id>.
export function urlFoto(foto, idRestaurante, comodin = COMODIN_PRODUCTO) {
  if (!foto) return comodin;
  if (/^\/api\/imagenes\/\d+$/.test(foto)) return foto;
  if (/^[\w.-]+\.(jpe?g|png|webp|gif)$/i.test(foto)) return `/imagenes/cod${idRestaurante}/${foto}`;
  return comodin;
}
