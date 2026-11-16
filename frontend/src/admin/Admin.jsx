import { useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { api, monedaChilena, urlFoto, COMODIN_EMPRESA } from '../api';
import { useAuth } from '../auth';
import Crud from './Crud';

const si = (v) => (v ? <span className="badge badge-success">Sí</span> : <span className="badge badge-secondary">No</span>);
const mini = (rid) => (f, ctx) => <img className="admin-miniatura" src={urlFoto(f.foto, rid ? f.id : ctx.idRestaurante, rid ? COMODIN_EMPRESA : undefined)} alt="" />;

const fRestaurante = { param: 'restaurante', etiqueta: 'Restaurante', endpoint: () => '/admin/restaurantes' };
const fCarta = { param: 'carta', etiqueta: 'Carta', endpoint: (v) => `/admin/cartas?restaurante=${v.restaurante}` };
const fCategoria = { param: 'categoria', etiqueta: 'Categoría', endpoint: (v) => `/admin/categorias?carta=${v.carta}` };

function Resumen() {
  const [r, setR] = useState(null);
  useEffect(() => { api.get('/admin/resumen').then(setR); }, []);
  if (!r) return null;
  const tarjetas = [
    ['Restaurantes', r.restaurantes, '/admin/restaurantes'],
    ['Cartas', r.cartas, '/admin/cartas'],
    ['Categorías', r.categorias, '/admin/categorias'],
    ['Ítems', r.items, '/admin/items'],
    ['Usuarios activos', r.usuarios, '/admin/usuarios'],
    ['Comentarios', r.comentarios, '/admin/comentarios'],
  ];
  return (
    <div>
      <h3 className="mb-4">Resumen</h3>
      <div className="row">
        {tarjetas.map(([t, n, to]) => (
          <div className="col-md-4 mb-3" key={t}>
            <Link to={to} className="card card-body admin-kpi text-reset text-decoration-none">
              <span className="admin-kpi-num">{n}</span>
              <span className="text-muted">{t}</span>
            </Link>
          </div>
        ))}
      </div>
    </div>
  );
}

const Restaurantes = () => (
  <Crud
    titulo="Restaurantes" endpoint="/admin/restaurantes"
    columnas={[
      { campo: 'foto', etiqueta: '', render: mini(true) },
      { campo: 'id', etiqueta: 'ID' },
      { campo: 'nombre', etiqueta: 'Nombre' },
      { campo: 'rut', etiqueta: 'RUT' },
      { campo: 'comuna', etiqueta: 'Dirección', render: (f) => `${f.calle} #${f.numero}, ${f.comuna}` },
      { campo: 'fono', etiqueta: 'Fono' },
      { campo: 'ver', etiqueta: 'Carta', render: (f) => <a href={`/restaurante/${f.id}`} target="_blank" rel="noreferrer">Ver</a> },
    ]}
    campos={[
      { campo: 'nombre', etiqueta: 'Nombre', requerido: true, max: 200 },
      { campo: 'rut', etiqueta: 'RUT', requerido: true, max: 12, placeholder: '12345678-9' },
      { campo: 'fono', etiqueta: 'Teléfono', requerido: true, max: 45 },
      { campo: 'email', etiqueta: 'Correo', tipo: 'email', max: 100 },
      { campo: 'calle', etiqueta: 'Calle', requerido: true, max: 100 },
      { campo: 'numero', etiqueta: 'Número', requerido: true, max: 15 },
      { campo: 'comuna', etiqueta: 'Comuna', requerido: true, max: 100 },
      { campo: 'region', etiqueta: 'Región', max: 100 },
      { campo: 'foto', etiqueta: 'Logo / foto', tipo: 'imagen', ancho: 'col-md-12' },
    ]}
    nuevo={{ region: 'Coquimbo' }}
  />
);

const Cartas = () => (
  <Crud
    titulo="Cartas" endpoint="/admin/cartas" filtros={[fRestaurante]} fk="restaurantes_id"
    columnas={[
      { campo: 'foto', etiqueta: '', render: mini() },
      { campo: 'nombre', etiqueta: 'Nombre' },
      { campo: 'orden', etiqueta: 'Orden' },
      { campo: 'visible', etiqueta: 'Visible', render: (f) => si(f.visible) },
    ]}
    campos={[
      { campo: 'nombre', etiqueta: 'Nombre', requerido: true, max: 45 },
      { campo: 'orden', etiqueta: 'Orden', tipo: 'number', min: 0 },
      { campo: 'visible', etiqueta: 'Visible en la carta', tipo: 'checkbox' },
      { campo: 'foto', etiqueta: 'Foto', tipo: 'imagen', ancho: 'col-md-12' },
    ]}
    nuevo={{ visible: true }}
  />
);

const Categorias = () => (
  <Crud
    titulo="Categorías" endpoint="/admin/categorias" filtros={[fRestaurante, fCarta]} fk="cartas_id"
    columnas={[
      { campo: 'nombre', etiqueta: 'Nombre' },
      { campo: 'orden', etiqueta: 'Orden' },
      { campo: 'visible', etiqueta: 'Visible', render: (f) => si(f.visible) },
    ]}
    campos={[
      { campo: 'nombre', etiqueta: 'Nombre', requerido: true, max: 100 },
      { campo: 'orden', etiqueta: 'Orden', tipo: 'number', min: 0 },
      { campo: 'visible', etiqueta: 'Visible en la carta', tipo: 'checkbox' },
    ]}
    nuevo={{ visible: true }}
  />
);

const Items = () => (
  <Crud
    titulo="Ítems (platos y bebidas)" endpoint="/admin/items" filtros={[fRestaurante, fCarta, fCategoria]} fk="categorias_id"
    columnas={[
      { campo: 'foto', etiqueta: '', render: mini() },
      { campo: 'nombre', etiqueta: 'Nombre' },
      { campo: 'precio', etiqueta: 'Precio', render: (f) => monedaChilena(f.precio) },
      { campo: 'puntuacion', etiqueta: '★', render: (f) => '★'.repeat(f.puntuacion || 0) },
      { campo: 'destacado', etiqueta: 'Destacado', render: (f) => si(f.destacado) },
      { campo: 'visible', etiqueta: 'Visible', render: (f) => si(f.visible) },
    ]}
    campos={[
      { campo: 'nombre', etiqueta: 'Nombre', requerido: true, max: 100 },
      { campo: 'precio', etiqueta: 'Precio (CLP)', tipo: 'number', min: 0 },
      { campo: 'descripcion', etiqueta: 'Descripción', tipo: 'textarea', max: 300 },
      { campo: 'observaciones', etiqueta: 'Observaciones', tipo: 'textarea', max: 300 },
      { campo: 'tiempo', etiqueta: 'Tiempo de preparación', max: 100, placeholder: '20 minutos' },
      { campo: 'puntuacion', etiqueta: 'Puntuación (0 a 5)', tipo: 'number', min: 0, maxNum: 5 },
      { campo: 'orden', etiqueta: 'Orden', tipo: 'number', min: 0 },
      { campo: 'visible', etiqueta: 'Visible', tipo: 'checkbox', ancho: 'col-md-3' },
      { campo: 'destacado', etiqueta: 'Destacado', tipo: 'checkbox', ancho: 'col-md-3' },
      { campo: 'foto', etiqueta: 'Foto', tipo: 'imagen', ancho: 'col-md-12' },
    ]}
    nuevo={{ visible: true, destacado: false, puntuacion: 0 }}
  />
);

const Usuarios = () => (
  <Crud
    titulo="Usuarios" endpoint="/admin/usuarios" textoBorrar="Desactivar"
    columnas={[
      { campo: 'id', etiqueta: 'ID' },
      { campo: 'nombre', etiqueta: 'Nombre' },
      { campo: 'email', etiqueta: 'Correo' },
      { campo: 'rol', etiqueta: 'Rol', render: (f) => <span className={`badge ${f.rol === 'admin' ? 'badge-danger' : 'badge-info'}`}>{f.rol}</span> },
      { campo: 'activo', etiqueta: 'Activo', render: (f) => si(f.activo) },
    ]}
    campos={[
      { campo: 'nombre', etiqueta: 'Nombre', requerido: true, max: 255 },
      { campo: 'email', etiqueta: 'Correo', tipo: 'email', requerido: true, max: 255 },
      { campo: 'rol', etiqueta: 'Rol', tipo: 'select', requerido: true, opciones: [{ valor: 'cliente', texto: 'Cliente' }, { valor: 'admin', texto: 'Administrador' }] },
      { campo: 'password', etiqueta: 'Contraseña (vacía = no cambiar)', tipo: 'password', requerido: true },
      { campo: 'activo', etiqueta: 'Activo', tipo: 'checkbox' },
    ]}
    nuevo={{ rol: 'cliente', activo: true }}
  />
);

const Comentarios = () => (
  <Crud
    titulo="Comentarios" endpoint="/admin/comentarios"
    columnas={[
      { campo: 'creado', etiqueta: 'Fecha', render: (f) => new Date(f.creado).toLocaleString('es-CL') },
      { campo: 'restaurante', etiqueta: 'Restaurante' },
      { campo: 'usuario', etiqueta: 'Usuario' },
      { campo: 'comentario', etiqueta: 'Comentario' },
    ]}
  />
);

function LoginAdmin() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const enviar = async (e) => {
    e.preventDefault();
    try {
      const u = await login(email, password);
      if (u.rol !== 'admin') setError('Su cuenta no tiene permisos de administrador.');
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <div className="container contendor" style={{ maxWidth: 420 }}>
      <div className="text-center mb-3"><img src="/img/logo.png" width="170" alt="PNK" /></div>
      <h4 className="text-center mb-3">Panel de administración</h4>
      <form onSubmit={enviar}>
        <input className="form-control mb-2" type="email" placeholder="Correo" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" />
        <input className="form-control mb-2" type="password" placeholder="Contraseña" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
        {error && <div className="alert alert-danger">{error}</div>}
        <button className="btn btn-primary btn-block">Ingresar</button>
      </form>
      <p className="text-center mt-3"><Link to="/">Volver al sitio</Link></p>
    </div>
  );
}

export default function Admin() {
  const { usuario, cargando, logout } = useAuth();
  if (cargando) return null;
  if (!usuario || usuario.rol !== 'admin') return <LoginAdmin />;

  const enlaces = [
    ['', 'Resumen'], ['restaurantes', 'Restaurantes'], ['cartas', 'Cartas'], ['categorias', 'Categorías'],
    ['items', 'Ítems'], ['usuarios', 'Usuarios'], ['comentarios', 'Comentarios'],
  ];
  return (
    <div className="admin-wrap">
      <aside className="admin-sidebar">
        <Link to="/"><img src="/img/logo.png" alt="PNK" className="admin-logo" /></Link>
        <nav className="nav flex-column">
          {enlaces.map(([to, t]) => (
            <NavLink key={to} end to={`/admin/${to}`} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>{t}</NavLink>
          ))}
        </nav>
        <div className="admin-usuario">
          <small>{usuario.nombre}</small><br />
          <a href="#" onClick={(e) => { e.preventDefault(); logout(); }}>Cerrar sesión</a>
        </div>
      </aside>
      <main className="admin-main">
        <Routes>
          <Route index element={<Resumen />} />
          <Route path="restaurantes" element={<Restaurantes />} />
          <Route path="cartas" element={<Cartas />} />
          <Route path="categorias" element={<Categorias />} />
          <Route path="items" element={<Items />} />
          <Route path="usuarios" element={<Usuarios />} />
          <Route path="comentarios" element={<Comentarios />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
      </main>
    </div>
  );
}
