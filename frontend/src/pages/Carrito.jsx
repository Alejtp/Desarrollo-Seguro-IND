// Port a React de mostrar_carrito.php
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, monedaChilena } from '../api';
import { useAuth } from '../auth';
import { NavLogin, IconoBasura } from '../components/Comunes';
import { Encabezado } from './Restaurante';

export default function Carrito() {
  const { id } = useParams();
  const { usuario, cargando } = useAuth();
  const [rest, setRest] = useState(null);
  const [carrito, setCarrito] = useState({ items: [], total: 0 });
  const [error, setError] = useState('');

  const cargar = useCallback(() => {
    if (!usuario) return;
    api.get(`/carrito?restaurante=${id}`).then(setCarrito).catch((e) => setError(e.message));
  }, [id, usuario]);

  useEffect(() => {
    api.get(`/restaurantes/${id}`).then(setRest).catch(() => setError('No se encontró el restaurante solicitado.'));
  }, [id]);
  useEffect(cargar, [cargar]);

  const eliminar = async (e, lineaId) => {
    e.preventDefault();
    await api.del(`/carrito/${lineaId}`);
    cargar();
  };
  const eliminarTodo = async (e) => {
    e.preventDefault();
    await api.del(`/carrito?restaurante=${id}`);
    cargar();
  };

  if (error) return (<><NavLogin /><div className="container contendor text-center"><h4>{error}</h4></div></>);
  if (!rest || cargando) return null;

  return (
    <>
      <NavLogin />
      <Encabezado
        rest={rest}
        derecha={<>
          <Link className="volver" to={`/restaurante/${id}`}>Volver a la Carta</Link>&nbsp;&nbsp;
          {usuario && <a className="limpiar" href="#" onClick={eliminarTodo}>Eliminar Todo</a>}
        </>}
      />
      <section><div className="container contendor"><div className="row"><div className="col-lg-12">
        <h4 className="intro-title" style={{ textAlign: 'center' }}>Productos Agregados para Solicitar</h4>
      </div></div></div></section>
      <section><div className="container contendor"><div className="row"><div className="col-lg-12">
        {!usuario ? (
          <p className="text-center">Inicie sesión para ver sus productos seleccionados.</p>
        ) : (
          <table className="table table-hover table-lg">
            <thead><tr><th>Código</th><th>Producto</th><th>Precios</th><th>Acción</th></tr></thead>
            <tbody>
              {carrito.items.map((l) => (
                <tr key={l.id}>
                  <th scope="row">{l.item_id}</th>
                  <td>{l.nombre}</td>
                  <td>{monedaChilena(l.precio)}</td>
                  <td><a href="#" aria-label="Eliminar producto" onClick={(e) => eliminar(e, l.id)}><IconoBasura /></a></td>
                </tr>
              ))}
              {carrito.items.length === 0 && (<tr><td colSpan="4" className="text-center">Todavía no hay productos seleccionados.</td></tr>)}
              {carrito.items.length > 0 && (<tr><th colSpan="2" className="text-right">Total</th><th colSpan="2">{monedaChilena(carrito.total)}</th></tr>)}
            </tbody>
          </table>
        )}
        <div><hr /><br />
          <h3 className="price-tag text-center">¡¡¡Si estás listo con tu pedido, llama al garzón para solicitarlo!!!</h3>
        </div>
      </div></div></div></section>
      <footer className="container contendor"><br /><hr />
        <div className="container"><div className="footer-bottom row align-items-center text-center">
          <p className="footer-text m-0 col-md-12">
            Copyright 2020, Todos los Derechos reservados PNK, <br />
            Sitio desarrollado para la Explotación de Vulnerabilidades Web, Laboratorio de Programación Segura I<br />
            <b>Área Tecnologías de Información y Ciberseguridad - Inacap Sede La Serena</b>
          </p>
        </div></div>
      </footer>
    </>
  );
}
