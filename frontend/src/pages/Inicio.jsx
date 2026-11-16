// Portada: listado de restaurantes (el sitio PHP exigía ?id= en la URL).
import { useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { api, urlFoto, COMODIN_EMPRESA } from '../api';
import { NavLogin, Footer, IconoUbicacion } from '../components/Comunes';

export default function Inicio() {
  const [params] = useSearchParams();
  const [lista, setLista] = useState([]);

  useEffect(() => { api.get('/restaurantes').then(setLista).catch(() => setLista([])); }, []);

  // Compatibilidad con los enlaces/QR antiguos: /?id=1 o /index.php?id=1
  const legado = params.get('id');
  if (legado && /^\d+$/.test(legado)) return <Navigate to={`/restaurante/${legado}`} replace />;

  return (
    <>
      <NavLogin />
      <section>
        <div className="container contendor">
          <div className="text-center"><img className="logosintituciones" src="/img/logo.png" width="190" alt="PNK" /></div>
          <div className="section-intro"><h4 className="intro-title">Restaurantes</h4></div>
          <div className="row">
            {lista.map((r) => (
              <div className="col-lg-6" key={r.id}>
                <Link to={`/restaurante/${r.id}`} className="text-reset text-decoration-none">
                  <div className="media align-items-center food-card">
                    <img className="mr-3 mr-sm-4" src={urlFoto(r.foto, r.id, COMODIN_EMPRESA)} alt="" width="120" />
                    <div className="media-body">
                      <div className="food-card-title"><h4>{r.nombre}</h4></div>
                      <p><IconoUbicacion /> {r.calle} #{r.numero}, {r.comuna}</p>
                    </div>
                  </div>
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>
      <Footer />
    </>
  );
}
