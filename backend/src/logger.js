// Registro de eventos en formato JSON (una línea por evento).
// ASVS 16.3.1: cada evento de autenticación queda con fecha (ts), evento y
// resultado. Nunca se registran contraseñas, tokens ni hashes; el correo se
// anonimiza (a***@dominio) y la IP se trunca al último octeto.

function anonimizarEmail(email) {
  if (typeof email !== 'string' || !email.includes('@')) return 'desconocido';
  const [usuario, dominio] = email.toLowerCase().split('@');
  return `${usuario.slice(0, 1)}***@${dominio}`;
}

function anonimizarIp(ip) {
  if (!ip) return undefined;
  const v4 = ip.replace(/^::ffff:/, '');
  if (/^\d+\.\d+\.\d+\.\d+$/.test(v4)) return v4.replace(/\.\d+$/, '.0');
  return ip.split(':').slice(0, 3).join(':') + '::';
}

// Claves que jamás deben aparecer en un registro.
const PROHIBIDAS = /pass|token|secret|hash|cookie|authorization/i;

let salida = (linea) => process.stdout.write(linea + '\n');

function escribir(nivel, evento, datos = {}) {
  const limpio = {};
  for (const [k, v] of Object.entries(datos)) {
    if (!PROHIBIDAS.test(k) && v !== undefined) limpio[k] = v;
  }
  salida(JSON.stringify({ ts: new Date().toISOString(), nivel, evento, ...limpio }));
}

module.exports = {
  info: (evento, datos) => escribir('info', evento, datos),
  aviso: (evento, datos) => escribir('warn', evento, datos),
  error: (evento, datos) => escribir('error', evento, datos),
  anonimizarEmail,
  anonimizarIp,
  // Permite a las pruebas capturar los registros.
  _setSalida: (fn) => { salida = fn; },
};
