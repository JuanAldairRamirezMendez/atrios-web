import { db } from './db';

const K_TOKEN = 'token';
const K_TECNICO = 'tecnico';
const K_ULTIMO = 'ultimo_tecnico_id';
const K_MODO = 'auth_modo';
const K_LOGOUT = 'logout_pendiente';

/** Token JWT (solo modo local). En OAuth la sesión vive en una cookie HttpOnly. */
export const getToken = () => localStorage.getItem(K_TOKEN);

export const getModo = () => localStorage.getItem(K_MODO) || 'local';

export function getTecnico() {
  try {
    return JSON.parse(localStorage.getItem(K_TECNICO));
  } catch {
    return null;
  }
}

async function prepararTecnico(tecnico) {
  // Si entra otro técnico en el mismo dispositivo, se borran los datos locales del anterior.
  const ultimo = localStorage.getItem(K_ULTIMO);
  if (ultimo && ultimo !== String(tecnico.id)) {
    await Promise.all(db.tables.map((t) => t.clear()));
  }
  localStorage.setItem(K_ULTIMO, String(tecnico.id));
  localStorage.setItem(K_TECNICO, JSON.stringify(tecnico));
}

/** Sesión local (JWT). */
export async function iniciarSesion(token, tecnico) {
  await prepararTecnico(tecnico);
  localStorage.setItem(K_TOKEN, token);
  localStorage.setItem(K_MODO, 'local');
  localStorage.removeItem(K_LOGOUT);
}

/**
 * Si el logout no pudo llegar al backend (p. ej. sin conexión), la cookie
 * HttpOnly sigue existiendo. Esta marca evita que la app vuelva a autenticar
 * automáticamente al recargar: se reintenta el logout antes de validar sesión.
 */
export const logoutPendiente = () => localStorage.getItem(K_LOGOUT) === '1';

export function marcarLogoutPendiente(pendiente = true) {
  if (pendiente) localStorage.setItem(K_LOGOUT, '1');
  else localStorage.removeItem(K_LOGOUT);
}

/**
 * Sesión OAuth: el token no se guarda en el navegador. Solo se cachea el
 * perfil para poder mostrar la app sin conexión.
 */
export async function guardarPerfil(tecnico, modo = 'oauth') {
  await prepararTecnico(tecnico);
  // En OAuth el JWT local no aplica. En modo local se conserva.
  if (modo === 'oauth') localStorage.removeItem(K_TOKEN);
  localStorage.setItem(K_MODO, modo);
}

/**
 * No borra la cola: si hay acciones sin enviar, se conservan para cuando el
 * técnico vuelva a entrar. El backend invalida la cookie de sesión.
 */
export function cerrarSesion() {
  localStorage.removeItem(K_TOKEN);
  localStorage.removeItem(K_TECNICO);
  localStorage.removeItem(K_MODO);
}
