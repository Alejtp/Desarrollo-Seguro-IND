import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Route, Routes, Navigate } from 'react-router-dom';
import { AuthProvider } from './auth';
import Inicio from './pages/Inicio';
import Restaurante from './pages/Restaurante';
import Carrito from './pages/Carrito';
import Registro from './pages/Registro';
import Admin from './admin/Admin';
import './extra.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Inicio />} />
          <Route path="/index.php" element={<Inicio />} />
          <Route path="/restaurante/:id" element={<Restaurante />} />
          <Route path="/restaurante/:id/carrito" element={<Carrito />} />
          <Route path="/registro" element={<Registro />} />
          <Route path="/admin/*" element={<Admin />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  </React.StrictMode>
);
