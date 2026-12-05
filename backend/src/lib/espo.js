import { HttpError } from './errors.js';

/**
 * Cliente mínimo de la API REST de EspoCRM.
 *
 * Toda la comunicación con EspoCRM ocurre SOLO en el backend. La API key
 * (o usuario/contraseña) nunca se envía al navegador.
 *
 * Variables de entorno:
 *   ESPO_BASE_URL   https://crm.ejemplo.com/api/v1
 *   ESPO_API_KEY    clave del usuario API (recomendado)
 *   ESPO_AUTH_MODE  "apikey" (por defecto) | "basic"
 *   ESPO_USERNAME   solo si ESPO_AUTH_MODE=basic
 *   ESPO_PASSWORD   solo si ESPO_AUTH_MODE=basic
 *   ESPO_TIMEOUT_MS tiempo máximo por petición (por defecto 15000)
 */

const base = () => (process.env.ESPO_BASE_URL || '').replace(/\/+$/, '');
const apiKey = () => process.env.ESPO_API_KEY || '';
const authMode = () => (process.env.ESPO_AUTH_MODE || 'apikey').toLowerCase();
const timeout = () => Number(process.env.ESPO_TIMEOUT_MS || 15000);

/** ¿Está configurada la integración con EspoCRM? */
export const espoHabilitado = () =>
  Boolean(
    base() &&
      (authMode() === 'basic'
        ? process.env.ESPO_USERNAME && process.env.ESPO_PASSWORD
        : apiKey())
  );

function cabeceras(extra = {}) {
  const h = { Accept: 'application/json', ...extra };
  if (authMode() === 'basic') {
    h.Authorization = `Basic ${Buffer.from(
      `${process.env.ESPO_USERNAME}:${process.env.ESPO_PASSWORD}`
    ).toString('base64')}`;
  } else {
    h['X-Api-Key'] = apiKey();
  }
  return h;
}

function asegurarConfig() {
  if (!espoHabilitado()) {
    throw new HttpError(
      503,
      'EspoCRM no está configurado. Define ESPO_BASE_URL y ESPO_API_KEY en el backend.'
    );
  }
}

async function pedir(method, path, body) {
  asegurarConfig();
  const url = `${base()}${path}`;
  const opts = { method, headers: cabeceras(), signal: AbortSignal.timeout(timeout()) };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(url, opts);
  } catch (err) {
    const motivo = err?.name === 'TimeoutError' ? 'tiempo de espera agotado' : err.message;
    throw new HttpError(502, `No se pudo conectar con EspoCRM (${motivo})`);
  }

  const texto = await res.text();
  let data = null;
  if (texto) {
    try {
      data = JSON.parse(texto);
    } catch {
      data = texto;
    }
  }

  if (!res.ok) {
    const msg = (data && (data.message || data.error)) || `HTTP ${res.status}`;
    const status = res.status === 404 ? 404 : res.status === 403 ? 403 : 502;
    throw new HttpError(status, `EspoCRM: ${msg}`);
  }
  return data;
}

/** Añade los filtros `where` en el formato que espera EspoCRM. */
function conFiltros(params, filtros) {
  filtros.forEach(([type, attribute, value], i) => {
    params.set(`where[${i}][type]`, type);
    params.set(`where[${i}][attribute]`, attribute);
    params.set(`where[${i}][value]`, String(value));
  });
  return params;
}

/* ----------------------------- Usuarios ----------------------------- */

export async function buscarUsuarioPorEmail(email) {
  const p = new URLSearchParams();
  p.set('maxSize', '1');
  p.set('select', 'id,name,userName,emailAddress');
  conFiltros(p, [['equals', 'emailAddress', email]]);
  const data = await pedir('GET', `/User?${p}`);
  return data?.list?.[0] ?? null;
}

/* --------------------------- WorkOrders ---------------------------- */

export async function listarWorkOrders({ espoUserId, desde, hasta }) {
  const p = new URLSearchParams();
  p.set('maxSize', '200');
  p.set('orderBy', 'dateStart');
  p.set('order', 'asc');
  p.set('expand', 'account,contact,assignedUser');

  const filtros = [['equals', 'assignedUserId', espoUserId]];
  if (desde) filtros.push(['greaterThanOrEquals', 'dateStart', desde]);
  if (hasta) filtros.push(['lessThan', 'dateStart', hasta]);
  conFiltros(p, filtros);

  const data = await pedir('GET', `/WorkOrder?${p}`);
  return data?.list ?? [];
}

export async function obtenerWorkOrder(id) {
  return pedir('GET', `/WorkOrder/${encodeURIComponent(id)}?expand=account,contact,assignedUser,opportunity`);
}

export async function actualizarEstadoWorkOrder(id, status) {
  return pedir('PATCH', `/WorkOrder/${encodeURIComponent(id)}`, { status });
}

/* ------------------------------ Notas ------------------------------ */

export async function crearNota({ workOrderId, texto }) {
  return pedir('POST', '/Note', {
    type: 'Post',
    parentType: 'WorkOrder',
    parentId: workOrderId,
    post: texto,
  });
}

export async function listarNotas(workOrderId) {
  const p = new URLSearchParams();
  p.set('maxSize', '200');
  p.set('orderBy', 'createdAt');
  p.set('order', 'asc');
  conFiltros(p, [
    ['equals', 'parentId', workOrderId],
    ['equals', 'parentType', 'WorkOrder'],
  ]);
  const data = await pedir('GET', `/Note?${p}`);
  return data?.list ?? [];
}

/* --------------------------- Adjuntos ------------------------------ */

export async function crearAdjunto({ workOrderId, nombre, mime, base64 }) {
  return pedir('POST', '/Attachment', {
    name: nombre,
    type: mime,
    role: 'Attachment',
    parentType: 'WorkOrder',
    parentId: workOrderId,
    contents: base64,
  });
}

export async function listarAdjuntos(workOrderId) {
  const p = new URLSearchParams();
  p.set('maxSize', '200');
  p.set('orderBy', 'createdAt');
  p.set('order', 'desc');
  conFiltros(p, [
    ['equals', 'parentId', workOrderId],
    ['equals', 'parentType', 'WorkOrder'],
  ]);
  const data = await pedir('GET', `/Attachment?${p}`);
  return data?.list ?? [];
}

export async function obtenerAdjunto(id) {
  return pedir('GET', `/Attachment/${encodeURIComponent(id)}`);
}

/**
 * Descarga el binario de un adjunto. EspoCRM expone el archivo en rutas
 * ligeramente distintas según la versión, así que se prueban en orden.
 */
export async function descargarAdjunto(adjunto) {
  asegurarConfig();
  const nombre = adjunto?.name || 'archivo';
  const rutas = [
    `/Attachment/${encodeURIComponent(adjunto.id)}/file/${encodeURIComponent(nombre)}`,
    `/Attachment/file/${encodeURIComponent(adjunto.id)}`,
    `/Attachment/${encodeURIComponent(adjunto.id)}/download`,
  ];

  for (const path of rutas) {
    try {
      const res = await fetch(`${base()}${path}`, {
        headers: cabeceras(),
        signal: AbortSignal.timeout(timeout()),
      });
      if (res.ok) {
        return {
          buffer: Buffer.from(await res.arrayBuffer()),
          contentType: res.headers.get('content-type') || adjunto.type || 'application/octet-stream',
        };
      }
    } catch {
      /* probar la siguiente ruta */
    }
  }
  throw new HttpError(404, 'No se pudo descargar el adjunto de EspoCRM');
}

/* ---------------------------- Mapeo DTO ---------------------------- */

function direccionDe(w, cuenta) {
  const directa = w.serviceAddress || w.address || w.shippingAddressStreet || null;
  if (directa) return directa;
  const partes = [
    cuenta?.billingAddressStreet,
    cuenta?.billingAddressCity,
    cuenta?.billingAddressState,
  ].filter(Boolean);
  return partes.length ? partes.join(', ') : 'Sin dirección';
}

/** Convierte un WorkOrder de EspoCRM al DTO que consume el frontend. */
export function mapWorkOrder(w, tecnicoNombre = null) {
  const cuenta = w.account || {};
  const contacto = w.contact || {};
  return {
    id: String(w.id),
    number: w.number ?? null,
    descripcion: w.name || w.description || 'Orden de trabajo',
    descripcion_trabajo: w.description ?? null,
    instrucciones: w.description ?? null,
    direccion: direccionDe(w, cuenta),
    fecha_programada: w.dateStart || w.dateEnd || w.dateDue || null,
    estado: w.status || 'Pending',
    prioridad: w.priority ?? null,
    cliente_id: cuenta.id ?? null,
    cliente_nombre: cuenta.name ?? 'Cliente',
    cliente_telefono: cuenta.phoneNumber || contacto.phoneNumber || null,
    contacto_nombre: contacto.name ?? null,
    tecnico_id: w.assignedUserId ?? null,
    tecnico_nombre: w.assignedUser?.name || tecnicoNombre,
    oportunidad: w.opportunity?.name ?? null,
    updated_at: w.modifiedAt ?? null,
  };
}
