/**
 * Utilidades de fecha/hora para la integración con EspoCRM.
 *
 * EspoCRM devuelve los campos `datetime` como "YYYY-MM-DD HH:mm:ss" en UTC,
 * sin sufijo de zona (ver documentación oficial de la API). Ese formato no es
 * ISO 8601: Safari/iOS lo interpreta como Invalid Date y Chrome lo trata como
 * hora local. Todo valor de fecha que salga de Espo debe pasar por
 * `normalizarFechaEspo()` antes de llegar al frontend.
 */

export const TZ = process.env.APP_TIMEZONE || 'America/Lima';
export const TZ_OFFSET = process.env.APP_TZ_OFFSET || '-05:00';

const RE_DATETIME = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.\d+)?$/;
const RE_DATE = /^(\d{4}-\d{2}-\d{2})$/;
const RE_ISO_ZONA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

/** Formato que espera EspoCRM para un datetime: UTC "YYYY-MM-DD HH:mm:ss". */
export function espoDateTime(date) {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

/**
 * Convierte un valor de fecha de EspoCRM a ISO 8601 con zona (UTC).
 * - "YYYY-MM-DD HH:mm:ss"  -> se interpreta como UTC (comportamiento de Espo).
 * - "YYYY-MM-DD"           -> fecha calendario; se ancla a medianoche de Lima.
 * - ISO con Z u offset     -> se respeta tal cual.
 * Devuelve null si el valor está vacío o no es una fecha válida.
 */
export function normalizarFechaEspo(valor) {
  if (valor === null || valor === undefined) return null;
  const s = String(valor).trim();
  if (!s) return null;

  if (RE_ISO_ZONA.test(s)) {
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }

  const dt = s.match(RE_DATETIME);
  if (dt) {
    const d = new Date(`${dt[1]}T${dt[2]}Z`);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }

  const soloFecha = s.match(RE_DATE);
  if (soloFecha) {
    const d = new Date(`${soloFecha[1]}T00:00:00${TZ_OFFSET}`);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }

  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

const fmtLima = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Fecha calendario (YYYY-MM-DD) en la zona horaria de la empresa. */
export function fechaLima(valor) {
  if (!valor) return null;
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return null;
  const partes = fmtLima.formatToParts(d);
  const obtener = (tipo) => partes.find((p) => p.type === tipo)?.value;
  const anio = obtener('year');
  const mes = obtener('month');
  const dia = obtener('day');
  return anio && mes && dia ? `${anio}-${mes}-${dia}` : null;
}

/** Año calendario en Lima (para códigos visibles). */
export function anioLima(valor) {
  const fecha = fechaLima(valor);
  return fecha ? Number(fecha.slice(0, 4)) : new Date().getFullYear();
}
