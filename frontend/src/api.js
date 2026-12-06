import axios from 'axios';
import { getToken, cerrarSesion } from './auth';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: 20000,
  // La sesión OAuth viaja en cookie HttpOnly; el navegador la envía sola.
  withCredentials: true,
});

api.interceptors.request.use((cfg) => {
  // Compatibilidad con AUTH_MODE=local (JWT). En OAuth no hay token guardado.
  const token = getToken();
  if (token) cfg.headers.Authorization = `Bearer ${token}`;
  return cfg;
});

// Rutas de autenticación que gestionan el 401 por sí mismas.
const SIN_REDIRECCION = ['/auth/login', '/auth/me', '/auth/config', '/auth/logout', '/auth/oauth'];

api.interceptors.response.use(
  (r) => r,
  (err) => {
    const url = err.config?.url || '';
    const esAuth = SIN_REDIRECCION.some((ruta) => url.includes(ruta));
    if (err.response?.status === 401 && !esAuth) {
      cerrarSesion();
      if (!window.location.pathname.startsWith('/login')) {
        window.location.assign('/login');
      }
    }
    return Promise.reject(err);
  }
);

export default api;
