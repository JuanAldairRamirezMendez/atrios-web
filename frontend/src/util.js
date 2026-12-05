/** UUID v4. crypto.randomUUID solo existe en HTTPS/localhost, por eso el plan B. */
export function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Date -> YYYY-MM-DD en la hora del dispositivo. */
export function ymd(d) {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

export const hoyLocal = () => ymd(new Date());
export const fechaLocal = (iso) => ymd(new Date(iso));

/** Lunes a domingo de la semana actual. */
export function semanaActual() {
  const hoy = new Date();
  const lunes = new Date(hoy);
  lunes.setDate(hoy.getDate() - ((hoy.getDay() + 6) % 7));
  const domingo = new Date(lunes);
  domingo.setDate(lunes.getDate() + 6);
  return { desde: ymd(lunes), hasta: ymd(domingo) };
}

export const hora = (iso) =>
  new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false });

export const fechaHora = (iso) =>
  new Date(iso).toLocaleString('es-PE', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

export const fechaCorta = (iso) =>
  new Date(iso).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });

export const fechaLarga = (iso) =>
  new Date(iso).toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' });

export const diaCorto = (iso) =>
  new Date(iso).toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric' });

/** Texto relativo: "hace 5 min", "hace 2 h"... */
export function hace(iso) {
  if (!iso) return '';
  const ms = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(ms)) return '';
  const min = Math.max(0, Math.floor(ms / 60000));
  if (min < 1) return 'hace instantes';
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.floor(h / 24)} d`;
}

/* ----------------------- Estados de WorkOrder ----------------------- */

export const ESTADOS = ['Pending', 'Scheduled', 'InProgress', 'Completed', 'Canceled'];

export const ESTADO_LABEL = {
  Pending: 'Pendiente',
  Scheduled: 'Programada',
  InProgress: 'En proceso',
  Completed: 'Completada',
  Canceled: 'Cancelada',
};

export const TRANSICIONES = {
  Pending: ['Scheduled', 'InProgress', 'Canceled'],
  Scheduled: ['InProgress', 'Canceled'],
  InProgress: ['Completed', 'Canceled'],
  Completed: [],
  Canceled: [],
};

export const puedeTransicionar = (desde, hacia) => (TRANSICIONES[desde] ?? []).includes(hacia);

/** Clase CSS del badge para cada estado. */
export const claseEstado = (estado) =>
  ({
    Pending: 'pendiente',
    Scheduled: 'pendiente',
    InProgress: 'en-proceso',
    Completed: 'guardado',
    Canceled: 'cancelado',
  })[estado] ?? 'pendiente';

/** Código visible de la orden: número de EspoCRM o derivado del id local. */
export const codigoServicio = (s) => {
  if (s.number) return `WO-${s.number}`;
  const anio = s.fecha_programada ? new Date(s.fecha_programada).getFullYear() : new Date().getFullYear();
  return `SER-${anio}-${String(s.id).padStart(4, '0')}`;
};

export const iniciales = (nombre = '') =>
  nombre.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || 'T';

/** Enlace "Cómo llegar": usa coordenadas si existen, si no la dirección. */
export function urlMapa(s) {
  const destino = s.latitud && s.longitud ? `${s.latitud},${s.longitud}` : encodeURIComponent(s.direccion);
  return `https://www.google.com/maps/dir/?api=1&destination=${destino}`;
}
