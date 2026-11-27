// ASVS V6 (autenticación) y V7 (gestión de sesión).
// Política: JWT HS256 en cookie httpOnly/SameSite=Strict, vigencia 2 h, con jti
// registrado en la tabla "sesiones". El logout revoca la sesión en el servidor.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { request, app, db, prepararBD, CUENTAS, evidencia, cerrar } = require('./helpers');

before(prepararBD);
after(cerrar);

const RUTA = '/api/carrito?restaurante=1';

test('ASVS V6/7.4.1 - antes, durante y después de la sesión (logout invalida el token)', async () => {
  const agente = request.agent(app);
  const antes = await agente.get(RUTA);

  const login = await agente.post('/api/auth/login').send(CUENTAS.cliente1);
  const cookie = login.headers['set-cookie'][0];
  const durante = await agente.get(RUTA);

  const logout = await agente.post('/api/auth/logout');
  const despues = await agente.get(RUTA);
  // Un atacante que copió la cookie antes del logout intenta reutilizarla.
  const reutilizada = await request(app).get(RUTA).set('Cookie', cookie.split(';')[0]);

  evidencia('V6-V7-sesion', {
    politica: 'JWT 2h, cookie httpOnly Secure SameSite=Strict, revocación por jti en tabla sesiones',
    atributos_cookie: cookie.replace(/pnk_token=[^;]+/, 'pnk_token=<oculto>'),
    antes: { estado: antes.status, respuesta: antes.body },
    login: { estado: login.status },
    durante: { estado: durante.status },
    logout: { estado: logout.status },
    despues: { estado: despues.status, respuesta: despues.body },
    token_reutilizado_tras_logout: { estado: reutilizada.status, respuesta: reutilizada.body },
  });

  assert.equal(antes.status, 401);
  assert.equal(login.status, 200);
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Strict/i);
  assert.equal(durante.status, 200);
  assert.equal(logout.status, 200);
  assert.equal(despues.status, 401);
  assert.equal(reutilizada.status, 401, 'el token debe quedar invalidado en el servidor');
});

test('ASVS 7.3.2 - una sesión vencida ya no da acceso', async () => {
  const agente = request.agent(app);
  await agente.post('/api/auth/login').send(CUENTAS.cliente2);
  await db.pool.query("UPDATE sesiones SET expira = now() - interval '1 second'");
  const r = await agente.get(RUTA);
  assert.equal(r.status, 401);
});

test('ASVS V6 - credenciales incorrectas dan un mensaje genérico', async () => {
  const r1 = await request(app).post('/api/auth/login').send({ email: CUENTAS.cliente1.email, password: 'incorrecta' });
  const r2 = await request(app).post('/api/auth/login').send({ email: 'noexiste@prueba.cl', password: 'incorrecta' });
  assert.equal(r1.status, 401);
  assert.deepEqual(r1.body, r2.body, 'no debe revelar si el usuario existe');
});
