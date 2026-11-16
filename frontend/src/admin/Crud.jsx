// Componente CRUD genérico para el panel de administración.
// Se configura con: endpoint, filtros en cascada (restaurante > carta > categoría),
// columnas de la tabla y campos del formulario.
import { useEffect, useMemo, useState } from 'react';
import { api, urlFoto } from '../api';

function CampoImagen({ valor, onChange, idRestaurante }) {
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState('');
  const subir = async (e) => {
    const archivo = e.target.files?.[0];
    if (!archivo) return;
    setError('');
    setSubiendo(true);
    try {
      const fd = new FormData();
      fd.append('imagen', archivo);
      const r = await api.post('/admin/imagenes', fd);
      onChange(r.url);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubiendo(false);
      e.target.value = '';
    }
  };
  return (
    <div className="d-flex align-items-center">
      {valor && <img src={urlFoto(valor, idRestaurante)} alt="" className="admin-miniatura mr-2" />}
      <input type="file" accept="image/jpeg,image/png,image/webp" className="form-control-file" onChange={subir} disabled={subiendo} />
      {valor && <button type="button" className="btn btn-sm btn-link text-danger" onClick={() => onChange('')}>Quitar</button>}
      {subiendo && <small className="ml-2">Subiendo…</small>}
      {error && <small className="ml-2 text-danger">{error}</small>}
    </div>
  );
}

function Formulario({ campos, inicial, onGuardar, onCancelar, idRestaurante }) {
  const [v, setV] = useState(inicial);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const set = (k, val) => setV((p) => ({ ...p, [k]: val }));

  const enviar = async (e) => {
    e.preventDefault();
    setError('');
    setGuardando(true);
    try {
      const datos = {};
      for (const c of campos) {
        if (c.soloCrear && inicial.id) continue;
        let val = v[c.campo];
        if (c.tipo === 'password' && !val) continue;
        if (c.tipo === 'number') val = val === '' || val === null || val === undefined ? null : Number(val);
        if (c.tipo === 'checkbox') val = !!val;
        datos[c.campo] = val ?? (c.tipo === 'checkbox' ? false : '');
      }
      await onGuardar(datos);
    } catch (err) {
      setError(err.detalles?.map((d) => `${d.campo}: ${d.mensaje}`).join(' · ') || err.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <form className="card card-body mb-4 admin-form" onSubmit={enviar}>
      <div className="row">
        {campos.map((c) => (
          <div key={c.campo} className={`form-group ${c.ancho || 'col-md-6'}`}>
            {c.tipo === 'checkbox' ? (
              <div className="form-check mt-4">
                <input id={`f-${c.campo}`} type="checkbox" className="form-check-input" checked={!!v[c.campo]} onChange={(e) => set(c.campo, e.target.checked)} />
                <label htmlFor={`f-${c.campo}`} className="form-check-label">{c.etiqueta}</label>
              </div>
            ) : (
              <>
                <label htmlFor={`f-${c.campo}`}>{c.etiqueta}{c.requerido && ' *'}</label>
                {c.tipo === 'imagen' ? (
                  <CampoImagen valor={v[c.campo]} onChange={(u) => set(c.campo, u)} idRestaurante={idRestaurante ?? v.id} />
                ) : c.tipo === 'textarea' ? (
                  <textarea id={`f-${c.campo}`} className="form-control" rows="2" maxLength={c.max} value={v[c.campo] ?? ''} onChange={(e) => set(c.campo, e.target.value)} />
                ) : c.tipo === 'select' ? (
                  <select id={`f-${c.campo}`} className="form-control" value={v[c.campo] ?? ''} onChange={(e) => set(c.campo, e.target.value)} required={c.requerido}>
                    {c.opciones.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
                  </select>
                ) : (
                  <input id={`f-${c.campo}`} className="form-control" type={c.tipo || 'text'} maxLength={c.max} min={c.min} max={c.maxNum}
                    placeholder={c.placeholder} required={c.requerido && !(c.tipo === 'password' && inicial.id)}
                    value={v[c.campo] ?? ''} onChange={(e) => set(c.campo, e.target.value)} />
                )}
              </>
            )}
          </div>
        ))}
      </div>
      {error && <div className="alert alert-danger">{error}</div>}
      <div>
        <button className="btn btn-success mr-2" type="submit" disabled={guardando}>{inicial.id ? 'Guardar cambios' : 'Crear'}</button>
        <button className="btn btn-outline-secondary" type="button" onClick={onCancelar}>Cancelar</button>
      </div>
    </form>
  );
}

// Selector en cascada (p. ej. restaurante -> carta -> categoría).
function Filtros({ filtros, valores, setValores }) {
  const [opciones, setOpciones] = useState({});
  useEffect(() => {
    filtros.forEach((f, i) => {
      const previos = filtros.slice(0, i);
      if (previos.some((p) => !valores[p.param])) return;
      api.get(f.endpoint(valores)).then((lista) => setOpciones((o) => ({ ...o, [f.param]: lista })));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(valores)]);

  return (
    <div className="form-row mb-3">
      {filtros.map((f, i) => (
        <div className="col-md-4" key={f.param}>
          <label>{f.etiqueta}</label>
          <select className="form-control" value={valores[f.param] || ''}
            disabled={filtros.slice(0, i).some((p) => !valores[p.param])}
            onChange={(e) => {
              const nuevo = { ...valores, [f.param]: e.target.value };
              filtros.slice(i + 1).forEach((s) => delete nuevo[s.param]);
              setValores(nuevo);
            }}>
            <option value="">— Seleccione —</option>
            {(opciones[f.param] || []).map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
          </select>
        </div>
      ))}
    </div>
  );
}

export default function Crud({ titulo, endpoint, filtros = [], fk, columnas, campos, nuevo = {}, puedeBorrar = true, textoBorrar = 'Eliminar' }) {
  const [valoresFiltro, setValoresFiltro] = useState({});
  const [filas, setFilas] = useState([]);
  const [editando, setEditando] = useState(null);
  const [error, setError] = useState('');

  const ultimo = filtros[filtros.length - 1];
  const listo = !ultimo || !!valoresFiltro[ultimo.param];
  const idRestaurante = valoresFiltro.restaurante;
  const url = useMemo(
    () => (ultimo ? `${endpoint}?${ultimo.param}=${valoresFiltro[ultimo.param]}` : endpoint),
    [endpoint, ultimo, valoresFiltro]
  );

  const cargar = () => {
    if (!listo) return setFilas([]);
    api.get(url).then(setFilas).catch((e) => setError(e.message));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(cargar, [url, listo]);

  const guardar = async (datos) => {
    if (fk) datos[fk] = Number(valoresFiltro[ultimo.param]);
    if (editando.id) await api.put(`${endpoint}/${editando.id}`, datos);
    else await api.post(endpoint, datos);
    setEditando(null);
    cargar();
  };

  const borrar = async (fila) => {
    if (!window.confirm(`¿${textoBorrar} "${fila.nombre ?? fila.id}"?`)) return;
    try {
      await api.del(`${endpoint}/${fila.id}`);
      cargar();
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <div>
      <div className="d-flex justify-content-between align-items-center mb-3">
        <h3 className="mb-0">{titulo}</h3>
        {campos && listo && !editando && (
          <button className="btn btn-primary" onClick={() => setEditando({ ...nuevo })}>+ Nuevo</button>
        )}
      </div>
      {filtros.length > 0 && <Filtros filtros={filtros} valores={valoresFiltro} setValores={setValoresFiltro} />}
      {error && <div className="alert alert-danger" onClick={() => setError('')}>{error}</div>}
      {editando && (
        <Formulario key={editando.id || 'nuevo'} campos={campos} inicial={editando} idRestaurante={idRestaurante}
          onGuardar={guardar} onCancelar={() => setEditando(null)} />
      )}
      {!listo ? (
        <p className="text-muted">Seleccione {ultimo.etiqueta.toLowerCase()} para ver sus registros.</p>
      ) : (
        <div className="table-responsive">
          <table className="table table-hover table-sm admin-tabla">
            <thead className="thead-light">
              <tr>{columnas.map((c) => <th key={c.campo}>{c.etiqueta}</th>)}<th className="text-right">Acciones</th></tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.id}>
                  {columnas.map((c) => (
                    <td key={c.campo}>{c.render ? c.render(f, { idRestaurante }) : String(f[c.campo] ?? '')}</td>
                  ))}
                  <td className="text-right text-nowrap">
                    {campos && <button className="btn btn-sm btn-outline-primary mr-1" onClick={() => setEditando({ ...f })}>Editar</button>}
                    {puedeBorrar && <button className="btn btn-sm btn-outline-danger" onClick={() => borrar(f)}>{textoBorrar}</button>}
                  </td>
                </tr>
              ))}
              {filas.length === 0 && <tr><td colSpan={columnas.length + 1} className="text-center text-muted">Sin registros</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
