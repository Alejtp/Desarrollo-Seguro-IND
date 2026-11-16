import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';

// Íconos SVG idénticos a los del index.php original.
export const IconoCarro = () => (
  <svg width="2em" height="2em" viewBox="0 0 16 16" className="bi bi-cart4" fill="currentColor">
    <path fillRule="evenodd" d="M0 2.5A.5.5 0 0 1 .5 2H2a.5.5 0 0 1 .485.379L2.89 4H14.5a.5.5 0 0 1 .485.621l-1.5 6A.5.5 0 0 1 13 11H4a.5.5 0 0 1-.485-.379L1.61 3H.5a.5.5 0 0 1-.5-.5zM3.14 5l.5 2H5V5H3.14zM6 5v2h2V5H6zm3 0v2h2V5H9zm3 0v2h1.36l.5-2H12zm1.11 3H12v2h.61l.5-2zM11 8H9v2h2V8zM8 8H6v2h2V8zM5 8H3.89l.5 2H5V8zm0 5a1 1 0 1 0 0 2 1 1 0 0 0 0-2zm-2 1a2 2 0 1 1 4 0 2 2 0 0 1-4 0zm9-1a1 1 0 1 0 0 2 1 1 0 0 0 0-2zm-2 1a2 2 0 1 1 4 0 2 2 0 0 1-4 0z" />
  </svg>
);
export const IconoUbicacion = () => (
  <svg width="1em" height="1em" viewBox="0 0 16 16" className="bi bi-geo-alt" fill="currentColor">
    <path fillRule="evenodd" d="M12.166 8.94C12.696 7.867 13 6.862 13 6A5 5 0 0 0 3 6c0 .862.305 1.867.834 2.94.524 1.062 1.234 2.12 1.96 3.07A31.481 31.481 0 0 0 8 14.58l.208-.22a31.493 31.493 0 0 0 1.998-2.35c.726-.95 1.436-2.008 1.96-3.07zM8 16s6-5.686 6-10A6 6 0 0 0 2 6c0 4.314 6 10 6 10z" />
    <path fillRule="evenodd" d="M8 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm0 1a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />
  </svg>
);
export const IconoFono = () => (
  <svg width="1em" height="1em" viewBox="0 0 16 16" className="bi bi-telephone-fill" fill="currentColor">
    <path fillRule="evenodd" d="M2.267.98a1.636 1.636 0 0 1 2.448.152l1.681 2.162c.309.396.418.913.296 1.4l-.513 2.053a.636.636 0 0 0 .167.604L8.65 9.654a.636.636 0 0 0 .604.167l2.052-.513a1.636 1.636 0 0 1 1.401.296l2.162 1.681c.777.604.849 1.753.153 2.448l-.97.97c-.693.693-1.73.998-2.697.658a17.47 17.47 0 0 1-6.571-4.144A17.47 17.47 0 0 1 .639 4.646c-.34-.967-.035-2.004.658-2.698l.97-.969z" />
  </svg>
);
export const IconoCorreo = () => (
  <svg width="1em" height="1em" viewBox="0 0 16 16" className="bi bi-envelope-fill" fill="currentColor">
    <path fillRule="evenodd" d="M.05 3.555A2 2 0 0 1 2 2h12a2 2 0 0 1 1.95 1.555L8 8.414.05 3.555zM0 4.697v7.104l5.803-3.558L0 4.697zM6.761 8.83l-6.57 4.027A2 2 0 0 0 2 14h12a2 2 0 0 0 1.808-1.144l-6.57-4.027L8 9.586l-1.239-.757zm3.436-.586L16 11.801V4.697l-5.803 3.546z" />
  </svg>
);
export const IconoReloj = () => (
  <svg width="1em" height="1em" viewBox="0 0 16 16" className="bi bi-alarm" fill="currentColor">
    <path fillRule="evenodd" d="M6.5 0a.5.5 0 0 0 0 1H7v1.07a7.001 7.001 0 0 0-3.273 12.474l-.602.602a.5.5 0 0 0 .707.708l.746-.746A6.97 6.97 0 0 0 8 16a6.97 6.97 0 0 0 3.422-.892l.746.746a.5.5 0 0 0 .707-.708l-.601-.602A7.001 7.001 0 0 0 9 2.07V1h.5a.5.5 0 0 0 0-1h-3zm1.038 3.018a6.093 6.093 0 0 1 .924 0 6 6 0 1 1-.924 0zM8.5 5.5a.5.5 0 0 0-1 0v3.362l-1.429 2.38a.5.5 0 1 0 .858.515l1.5-2.5A.5.5 0 0 0 8.5 9V5.5zM0 3.5c0 .753.333 1.429.86 1.887A8.035 8.035 0 0 1 4.387 1.86 2.5 2.5 0 0 0 0 3.5zM13.5 1c-.753 0-1.429.333-1.887.86a8.035 8.035 0 0 1 3.527 3.527A2.5 2.5 0 0 0 13.5 1z" />
  </svg>
);
export const IconoBasura = () => (
  <svg width="2em" height="2em" viewBox="0 0 16 16" className="bi bi-trash-fill text-danger" fill="currentColor">
    <path fillRule="evenodd" d="M2.5 1a1 1 0 0 0-1 1v1a1 1 0 0 0 1 1H3v9a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2V4h.5a1 1 0 0 0 1-1V2a1 1 0 0 0-1-1H10a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1H2.5zm3 4a.5.5 0 0 1 .5.5v7a.5.5 0 0 1-1 0v-7a.5.5 0 0 1 .5-.5zM8 5a.5.5 0 0 1 .5.5v7a.5.5 0 0 1-1 0v-7A.5.5 0 0 1 8 5zm3 .5a.5.5 0 0 0-1 0v7a.5.5 0 0 0 1 0v-7z" />
  </svg>
);

export function Estrellas({ n }) {
  return (
    <ul className="rating-star">
      {Array.from({ length: Math.max(0, Math.min(5, n || 0)) }, (_, i) => (
        <li key={i}><i className="ti-star"></i></li>
      ))}
    </ul>
  );
}

// Barra superior con el formulario de ingreso (igual que el index.php).
export function NavLogin() {
  const { usuario, login, logout } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const enviar = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await login(email, password);
      setPassword('');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <nav className="navbar navbar-light bg-light">
      {!usuario ? (
        <form className="form-inline" onSubmit={enviar}>
          <div className="form-group">
            <div className="input-group-prepend"><span className="input-group-text">@</span></div>
            <input type="email" className="form-control" placeholder="Usuario" autoComplete="username"
              value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div className="form-group">
            <input type="password" className="form-control" placeholder="Contraseña" autoComplete="current-password"
              value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          <button type="submit" className="btn btn-outline-primary my-2 my-sm-0">Ingresar</button>
          <Link to="/registro" className="ml-3">Crear cuenta</Link>
          {error && <span className="text-danger ml-3">{error}</span>}
        </form>
      ) : (
        <span>
          Bienvenido : {usuario.nombre} -{' '}
          {usuario.rol === 'admin' && (<><Link to="/admin">Panel de administración</Link> - </>)}
          <a href="#" onClick={(e) => { e.preventDefault(); logout(); }}>Cerrar Sesión</a>
        </span>
      )}
    </nav>
  );
}

export function Footer() {
  return (
    <footer className="footer-area section-gap"><br />
      <div className="container">
        <div className="footer-bottom row align-items-center text-center">
          <p className="footer-text m-0 col-md-12">
            Copyright 2020, Todos los Derechos reservados PNK, <br />
            Sitio desarrollado para la Explotación de Vulnerabilidades Web, Laboratorio de Programación Segura I<br />
            <b>Área Tecnologías de Información y Ciberseguridad - Inacap Sede La Serena</b><br /><br />
          </p>
        </div>
      </div>
    </footer>
  );
}

// Modal estilo Bootstrap 4 sin jQuery.
export function Modal({ titulo, children, onCerrar }) {
  return (
    <>
      <div className="modal fade show d-block" tabIndex="-1" role="dialog" onClick={onCerrar}>
        <div className="modal-dialog" role="document" onClick={(e) => e.stopPropagation()}>
          <div className="modal-content">
            <div className="modal-header">
              <h5 className="modal-title text-lg-center">{titulo}</h5>
              <button type="button" className="close" aria-label="Cerrar" onClick={onCerrar}>
                <span aria-hidden="true">&times;</span>
              </button>
            </div>
            <div className="modal-body">{children}</div>
          </div>
        </div>
      </div>
      <div className="modal-backdrop fade show"></div>
    </>
  );
}
