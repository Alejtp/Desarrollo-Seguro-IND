import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { Footer } from '../components/Comunes';

export default function Registro() {
  const { registro } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ nombre: '', email: '', password: '' });
  const [error, setError] = useState('');

  const enviar = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await registro(f);
      nav('/');
    } catch (err) {
      setError(err.detalles?.map((d) => d.mensaje).join('. ') || err.message);
    }
  };
  const cambio = (k) => (e) => setF({ ...f, [k]: e.target.value });

  return (
    <>
      <section>
        <div className="container contendor" style={{ maxWidth: 480 }}>
          <div className="text-center"><Link to="/"><img src="/img/logo.png" width="170" alt="PNK" /></Link></div>
          <div className="section-intro"><h4 className="intro-title">Crear cuenta</h4></div>
          <form onSubmit={enviar}>
            <div className="form-group"><label>Nombre</label>
              <input className="form-control" value={f.nombre} onChange={cambio('nombre')} required maxLength={100} /></div>
            <div className="form-group"><label>Correo</label>
              <input type="email" className="form-control" value={f.email} onChange={cambio('email')} required autoComplete="username" /></div>
            <div className="form-group"><label>Contraseña (mínimo 8 caracteres)</label>
              <input type="password" className="form-control" value={f.password} onChange={cambio('password')} required minLength={8} autoComplete="new-password" /></div>
            {error && <div className="alert alert-danger">{error}</div>}
            <button className="btn btn-success btn-block" type="submit">Registrarme</button>
          </form>
        </div>
      </section>
      <Footer />
    </>
  );
}
