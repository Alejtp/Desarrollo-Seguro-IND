import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [usuario, setUsuario] = useState(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    api.get('/auth/me').then(setUsuario).catch(() => setUsuario(null)).finally(() => setCargando(false));
  }, []);

  const login = useCallback(async (email, password) => {
    const u = await api.post('/auth/login', { email, password });
    setUsuario(u);
    return u;
  }, []);

  const registro = useCallback(async (datos) => {
    const u = await api.post('/auth/registro', datos);
    setUsuario(u);
    return u;
  }, []);

  const logout = useCallback(async () => {
    await api.post('/auth/logout').catch(() => {});
    setUsuario(null);
  }, []);

  return (
    <AuthCtx.Provider value={{ usuario, cargando, login, logout, registro }}>{children}</AuthCtx.Provider>
  );
}

export const useAuth = () => useContext(AuthCtx);
