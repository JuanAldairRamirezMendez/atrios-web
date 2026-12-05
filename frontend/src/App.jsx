import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { getToken } from './auth';
import Layout from './components/Layout';
import Login from './pages/Login';
import Asignaciones from './pages/Asignaciones';
import Servicio from './pages/Servicio';
import Evidencias from './pages/Evidencias';
import Finalizado from './pages/Finalizado';

function Privada({ children }) {
  return getToken() ? children : <Navigate to="/login" replace />;
}

export default function App() {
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
