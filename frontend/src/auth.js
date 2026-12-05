import { db } from './db';

const K_TOKEN = 'token';
const K_TECNICO = 'tecnico';
const K_ULTIMO = 'ultimo_tecnico_id';

export const getToken = () => localStorage.getItem(K_TOKEN);

export function getTecnico() {
  try {
    return JSON.parse(localStorage.getItem(K_TECNICO));
  } catch {
    return null;
  }
}

export async function iniciarSesion(token, tecnico) {
  // Si entra otro técnico en el mismo dispositivo, se borran los datos locales del anterior
  const ultimo = localStorage.getItem(K_ULTIMO);
  if (ultimo && ultimo !== String(tecnico.id)) {
    await Promise.all(db.tables.map((t) => t.clear()));
  }
  localStorage.setItem(K_ULTIMO, String(tecnico.id));
  localStorage.setItem(K_TOKEN, token);
  localStorage.setItem(K_TECNICO, JSON.stringify(tecnico));
}

/** No borra la cola: si hay acciones sin enviar, se conservan para cuando el técnico vuelva a entrar. */
export function cerrarSesion() {
  localStorage.removeItem(K_TOKEN);
  localStorage.removeItem(K_TECNICO);
}
