// Port a React de pnkSecurity/index.php: datos del restaurante, destacados,
// cartas en pestañas con sus categorías e ítems, y comentarios.
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, monedaChilena, urlFoto, COMODIN_EMPRESA } from '../api';
import { useAuth } from '../auth';
import {
  NavLogin, Footer, Modal, Estrellas, IconoCarro, IconoUbicacion, IconoFono, IconoCorreo, IconoReloj,
} from '../components/Comunes';

export function Encabezado({ rest, derecha }) {
  return (
    <section>
      <div className="container contendor">
        <div className="row">
          <div className="col-lg-4">
            <div style={{ textAlign: 'center' }}>
              <div className="media"><Link to="/"><img className="logosintituciones" src="/img/logo.png" width="190" alt="PNK" /></Link></div>
            </div>
          </div>
          <div className="col-lg-4">
            <div style={{ textAlign: 'center' }}>
              <div className="media">
                <img className="logosintituciones" src={urlFoto(rest.foto, rest.id, COMODIN_EMPRESA)} width="170" alt={rest.nombre} />
              </div>
            </div>
          </div>
          <div className="col-lg-4">
            <div className="carro"><div className="media float-right">{derecha}</div></div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Restaurante() {
  const { id } = useParams();
  const { usuario } = useAuth();
  const [rest, setRest] = useState(null);
  const [menu, setMenu] = useState(null);
  const [comentarios, setComentarios] = useState([]);
  const [tab, setTab] = useState(null);
  const [modal, setModal] = useState(null);
  const [texto, setTexto] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
    Promise.all([
      api.get(`/restaurantes/${id}`),
      api.get(`/restaurantes/${id}/menu`),
      api.get(`/restaurantes/${id}/comentarios`),
    ])
      .then(([r, m, c]) => {
        setRest(r);
        setMenu(m);
        setComentarios(c);
        setTab(m.cartas[0]?.id ?? null);
        document.title = r.nombre;
      })
      .catch((e) => setError(e.status === 404 ? 'No se encontró el restaurante solicitado.' : 'Debe seleccionar un restaurante válido.'));
  }, [id]);

  const seleccionar = async (e, itemId) => {
    e.preventDefault();
    if (!usuario) {
      setModal('Debe iniciar sesión para seleccionar productos.');
      return;
    }
    try {
      await api.post('/carrito', { itemId });
      setModal('El producto seleccionado, ha sido agregado sin problemas!!!');
    } catch (err) {
      setModal(err.message);
    }
  };

  const comentar = async (e) => {
    e.preventDefault();
    try {
      const c = await api.post(`/restaurantes/${id}/comentarios`, { comentario: texto });
      setComentarios([c, ...comentarios]);
      setTexto('');
    } catch (err) {
      setModal(err.message);
    }
  };

  if (error) return (<><NavLogin /><div className="container contendor text-center"><h4>{error}</h4><Link to="/">Volver</Link></div></>);
  if (!rest || !menu) return <NavLogin />;

  return (
    <>
      <NavLogin />
      <Encabezado
        rest={rest}
        derecha={<Link className="button_carrito" to={`/restaurante/${rest.id}/carrito`}><IconoCarro /> Productos Seleccionados</Link>}
      />
      <section>
        <div className="container contendor">
          <div className="row"><div className="col-lg-12"><div className="text-center">
            <h4>{rest.nombre}</h4>
            <h5><IconoUbicacion /> {rest.calle} #{rest.numero}, {rest.comuna}</h5>
            <h5>
              {rest.fono && (<><IconoFono /> {rest.fono} </>)}
              {rest.email && (<><IconoCorreo /> {rest.email}</>)}
            </h5>
          </div></div></div>
        </div>
      </section>

      {menu.destacados.length > 0 && (
        <section className="destacados">
          <div className="container contendor">
            <div className="section-intro"><h4 className="intro-title">Menús Destacados</h4></div>
            <div className="carrusel-destacados">
              {menu.destacados.map((d) => (
                <div className="featured-item" key={d.id}>
                  <img className="card-img rounded-0" width="350" height="235" src={urlFoto(d.foto, rest.id)} alt="" />
                  <div className="item-body">
                    <h3>{d.nombre}</h3>
                    <p>{d.descripcion}<br />{d.observaciones}<br />{d.tiempo && (<><IconoReloj /> {d.tiempo}</>)}</p>
                    <div className="d-flex justify-content-between">
                      <Estrellas n={d.puntuacion} />
                      <h3 className="price-tag">{monedaChilena(d.precio)}</h3>
                    </div>
                    <a className="button" href="#" style={{ margin: 0 }} onClick={(e) => seleccionar(e, d.id)}>Seleccionar</a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      <section>
        <div className="container contendor"><div className="container"><div className="row"><div className="col-lg-12">
          <nav>
            <div className="nav nav-tabs nav-fill" role="tablist">
              {menu.cartas.map((c) => (
                <a key={c.id} href="#" role="tab" aria-selected={tab === c.id}
                  className={`nav-item nav-link ${tab === c.id ? 'active' : ''}`}
                  onClick={(e) => { e.preventDefault(); setTab(c.id); }}>{c.nombre}</a>
              ))}
            </div>
          </nav>
          <div className="tab-content py-3 px-3 px-sm-0">
            {menu.cartas.filter((c) => c.id === tab).map((c) => (
              <div className="tab-pane fade show active" key={c.id} role="tabpanel">
                {c.categorias.length === 0 && (
                  <div className="row"><div className="col-lg-12"><div className="text-center"><h4>No hay información para Mostrar</h4></div></div></div>
                )}
                {c.categorias.map((cat) => (
                  <div key={cat.id}>
                    <div className="section-intro mb-20px"><h4 className="intro-title">{cat.nombre}</h4></div>
                    <div className="row">
                      {cat.items.length === 0 && (
                        <div className="col-lg-12"><div className="text-center"><h4>No Información para Mostrar</h4></div></div>
                      )}
                      {cat.items.map((it) => (
                        <div key={it.id} className={cat.items.length > 1 ? 'col-lg-6' : 'col-lg-12'}>
                          <div className="media align-items-center food-card">
                            <img className="mr-3 mr-sm-4" src={urlFoto(it.foto, rest.id)} alt="" width="120" />
                            <div className="media-body">
                              <div className="d-flex justify-content-between food-card-title">
                                <h4>{it.nombre}</h4>
                                <h3 className="price-tag">{monedaChilena(it.precio)}</h3>
                              </div>
                              <p>{it.descripcion}<br />{it.observaciones}</p>
                              {it.tiempo && <p><IconoReloj /> {it.tiempo}</p>}
                              <Estrellas n={it.puntuacion} />
                              <a className="button float-right" href="#" onClick={(e) => seleccionar(e, it.id)}>Seleccionar</a>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div></div></div></div>
      </section>

      <section>
        <div className="container contendor"><div className="container"><div className="row"><div className="col-lg-12">
          <div className="section-intro">
            <h4 className="intro-title">Comentarios</h4>
            {usuario && (
              <form onSubmit={comentar}>
                <div className="form-group">
                  <label>Nombre:</label>
                  <input type="text" className="form-control" value={usuario.nombre} readOnly />
                </div>
                <div className="form-group">
                  <label htmlFor="comentario">Comentario:</label>
                  <textarea className="form-control" rows="5" id="comentario" maxLength={1000} required
                    value={texto} onChange={(e) => setTexto(e.target.value)} />
                </div>
                <button type="submit" className="btn btn-success">Comentar</button>
              </form>
            )}
          </div>
          <br />
          {/* React escapa el texto automáticamente: el XSS almacenado (VUL-06) no es posible aquí */}
          {comentarios.map((c) => (
            <div key={c.id}>
              <div className="card bg-light"><div className="card-body"><b>{c.usuario}</b><br />{c.comentario}</div></div>
              <br />
            </div>
          ))}
          <hr />
        </div></div></div></div>
      </section>

      {modal && <Modal titulo="Selección de Producto" onCerrar={() => setModal(null)}>{modal}</Modal>}
      <Footer />
    </>
  );
}
