/** UUID v4. crypto.randomUUID solo existe en HTTPS/localhost, por eso el plan B. */
export function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * Zona horaria de la empresa. Se usa explícitamente en todos los formateos
 * para que la agenda no dependa de la zona del dispositivo del técnico.
 */
export const TZ_LIMA = 'America/Lima';

const fmtYmdLima = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ_LIMA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Date -> YYYY-MM-DD en la hora de Lima. */
export function ymd(d = new Date()) {
  const partes = fmtYmdLima.formatToParts(d);
  const obtener = (tipo) => partes.find((p) => p.type === tipo)?.value;
  return `${obtener('year')}-${obtener('month')}-${obtener('day')}`;
}

export const hoyLocal = () => ymd(new Date());

/** ISO -> YYYY-MM-DD en Lima. Devuelve null si la fecha no es válida. */
export const fechaLocal = (iso) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : ymd(d);
};

/**
 * Lunes a domingo de la semana que contiene `fecha`, desplazada `offset`
 * semanas. Se calcula sobre la fecha calendario (no sobre la hora del
 * dispositivo) para evitar saltos en los bordes lunes/domingo.
 */
export function semanaDe(fecha = new Date(), offset = 0) {
  const base = typeof fecha === 'string' ? fecha.slice(0, 10) : ymd(fecha);
  const [anio, mes, dia] = base.split('-').map(Number);
  const calendario = new Date(Date.UTC(anio, mes - 1, dia, 12));
  const diaSemana = calendario.getUTCDay(); // 0 = domingo
  const lunes = new Date(calendario);
  lunes.setUTCDate(calendario.getUTCDate() - ((diaSemana + 6) % 7) + offset * 7);
  const domingo = new Date(lunes);
  domingo.setUTCDate(lunes.getUTCDate() + 6);
  const fmt = (d) =>
    `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
      d.getUTCDate()
    ).padStart(2, '0')}`;
  return { desde: fmt(lunes), hasta: fmt(domingo) };
}

/** Lunes a domingo de la semana actual. */
export function semanaActual() {
  return semanaDe(new Date(), 0);
}

const opcionesHora = { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ_LIMA };

export const hora = (iso) =>
  iso ? new Date(iso).toLocaleTimeString('es-PE', opcionesHora) : '';

export const fechaHora = (iso) =>
  iso
    ? new Date(iso).toLocaleString('es-PE', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: TZ_LIMA,
      })
    : '';

export const fechaCorta = (iso) =>
  iso
    ? new Date(iso).toLocaleDateString('es-PE', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: TZ_LIMA,
      })
    : '';

/** Formatea un día calendario "YYYY-MM-DD" sin desplazarlo por zona horaria. */
export const fechaCortaDia = (ymdStr) =>
  ymdStr
    ? new Date(`${ymdStr.slice(0, 10)}T12:00:00-05:00`).toLocaleDateString('es-PE', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: TZ_LIMA,
      })
    : '';

export const fechaLarga = (iso) =>
  iso
    ? new Date(iso).toLocaleDateString('es-PE', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        timeZone: TZ_LIMA,
      })
    : '';

export const diaCorto = (iso) =>
  iso
    ? new Date(iso).toLocaleDateString('es-PE', {
        weekday: 'short',
        day: 'numeric',
        timeZone: TZ_LIMA,
      })
    : '';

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
  const anio = s.fecha_programada
    ? Number((fechaLocal(s.fecha_programada) ?? '').slice(0, 4)) || new Date().getFullYear()
    : new Date().getFullYear();
  return `SER-${anio}-${String(s.id).padStart(4, '0')}`;
};

export const iniciales = (nombre = '') =>
  nombre.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || 'T';

/** Enlace "Cómo llegar": usa coordenadas si existen, si no la dirección. */
export function urlMapa(s) {
  const destino = s.latitud && s.longitud ? `${s.latitud},${s.longitud}` : encodeURIComponent(s.direccion);
  return `https://www.google.com/maps/dir/?api=1&destination=${destino}`;
}
