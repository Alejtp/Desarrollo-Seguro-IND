// Configuración centralizada a partir de variables de entorno.
// Ningún secreto queda escrito en el código: todo llega por .env (local)
// o por el user-data de la plantilla de lanzamiento (AWS).

function requerida(nombre, defecto) {
  const valor = process.env[nombre] ?? defecto;
  if (valor === undefined || valor === '') {
    throw new Error(`Falta la variable de entorno obligatoria ${nombre}`);
  }
  return valor;
}

const produccion = process.env.NODE_ENV === 'production';

const config = {
  produccion,
  puerto: Number(process.env.PORT || 4000),
  db: {
    host: requerida('PGHOST', 'localhost'),
    port: Number(process.env.PGPORT || 5432),
    database: requerida('PGDATABASE', 'pnk_security'),
    user: requerida('PGUSER', 'pnk'),
    password: requerida('PGPASSWORD'),
    // RDS exige/admite TLS. Con PGSSL=true se cifra la conexión backend -> BD.
    ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : false,
    max: Number(process.env.PGPOOL_MAX || 10),
  },
  jwt: {
    secreto: requerida('JWT_SECRET'),
    expira: process.env.JWT_EXPIRES || '2h',
  },
  // Detrás de Cloudflare + ALB el tráfico del navegador es HTTPS:
  // la cookie se marca Secure para que nunca viaje por HTTP plano.
  cookieSegura: process.env.COOKIE_SECURE === 'true',
  admin: {
    nombre: process.env.ADMIN_NAME || 'Administrador',
    email: process.env.ADMIN_EMAIL || '',
    password: process.env.ADMIN_PASSWORD || '',
  },
  autoMigrar: process.env.AUTO_MIGRATE !== 'false',
};

if (config.jwt.secreto.length < 32) {
  throw new Error('JWT_SECRET debe tener al menos 32 caracteres');
}

module.exports = config;
