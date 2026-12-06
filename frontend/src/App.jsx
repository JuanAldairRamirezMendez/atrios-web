import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import api from './api';
import {
  getTecnico,
  guardarPerfil,
  cerrarSesion,
  logoutPendiente,
  marcarLogoutPendiente,
} from './auth';
import Layout from './components/Layout';
import Login from './pages/Login';
import Asignaciones from './pages/Asignaciones';
import Servicio from './pages/Servicio';
import Evidencias from './pages/Evidencias';
import Finalizado from './pages/Finalizado';

function Privada({ children }) {
  return getTecnico() ? children : <Navigate to="/login" replace />;
}

export default function App() {
  const [estado, setEstado] = useState('cargando');

  useEffect(() => {
    let vivo = true;

    (async () => {
      // Un login OAuth recién completado reemplaza la cookie anterior.
      const consulta = new URLSearchParams(window.location.search);
      if (consulta.get('login') === '1') {
        marcarLogoutPendiente(false);
        consulta.delete('login');
        const resto = consulta.toString();
        window.history.replaceState(
          {},
          '',
          `${window.location.pathname}${resto ? `?${resto}` : ''}${window.location.hash}`
        );
      }

      // Un logout anterior no llegó al servidor. Se reintenta antes de
      // cualquier validación para no reabrir la sesión automáticamente.
      if (logoutPendiente()) {
        let cerrado = false;
        try {
          await api.post('/auth/logout');
          cerrado = true;
        } catch {
          // Sigue sin conexión: se mantiene la marca.
        }
        if (cerrado) marcarLogoutPendiente(false);
        cerrarSesion();
        if (vivo) setEstado('anon');
        return;
      }

      try {
        const { data } = await api.get('/auth/me');
        await guardarPerfil(data.tecnico, data.modo);
        if (vivo) setEstado('ok');
      } catch (err) {
        if (err.response?.status === 401) {
          cerrarSesion();
          if (vivo) setEstado('anon');
          return;
        }
        // Sin conexión: si hay un perfil cacheado, se permite entrar y usar
        // la agenda/cola offline. La sesión se validará al reconectar.
        if (vivo) setEstado(getTecnico() ? 'ok' : 'anon');
      }
    })();

    return () => {
      vivo = false;
    };
  }, []);

  if (estado === 'cargando') {
    return (
      <div style={{ padding: '48px 20px', textAlign: 'center' }}>
        <p className="nota-carga">Cargando…</p>
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route
          element={
            <Privada>
              <Layout />
            </Privada>
          }
        >
          <Route path="/agenda" element={<Asignaciones />} />
          <Route path="/servicio/:id" element={<Servicio />} />
          <Route path="/servicio/:id/evidencias" element={<Evidencias />} />
          <Route path="/servicio/:id/finalizado" element={<Finalizado />} />
        </Route>
        <Route path="*" element={<Navigate to="/agenda" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
