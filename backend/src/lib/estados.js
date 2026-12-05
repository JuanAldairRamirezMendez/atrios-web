/**
 * Estados de WorkOrder en EspoCRM y transiciones permitidas.
 * Se validan SIEMPRE en el backend; el frontend solo las refleja.
 *
 * Flujo normal: Pending -> Scheduled -> InProgress -> Completed
 * Canceled es terminal. Pending también puede pasar directo a InProgress
 * (trabajo urgente que no se programó con antelación).
 */
export const ESTADOS = ['Pending', 'Scheduled', 'InProgress', 'Completed', 'Canceled'];

export const TRANSICIONES = {
  Pending: ['Scheduled', 'InProgress', 'Canceled'],
  Scheduled: ['InProgress', 'Canceled'],
  InProgress: ['Completed', 'Canceled'],
  Completed: [],
  Canceled: [],
};

export const ETIQUETAS = {
  Pending: 'Pendiente',
  Scheduled: 'Programada',
  InProgress: 'En proceso',
  Completed: 'Completada',
  Canceled: 'Cancelada',
};

/** Estados que cuentan como "trabajo abierto" (no terminales). */
export const ABIERTOS = ['Pending', 'Scheduled', 'InProgress'];

export function puedeTransicionar(desde, hacia) {
  return (TRANSICIONES[desde] ?? []).includes(hacia);
}

/** Normaliza estados antiguos de la app (por si quedan datos viejos). */
export function normalizarEstado(estado) {
  if (!estado) return 'Pending';
  const mapa = {
    pendiente: 'Pending',
    en_proceso: 'InProgress',
    finalizado: 'Completed',
  };
  return mapa[estado] ?? estado;
}
