import { db } from './db';
import api from './api';
import { subirFoto } from './storage';
import { uuid, fechaLocal } from './util';

let enCurso = null;

function textoError(e) {
  const delServidor = e?.response?.data?.error;
  if (delServidor) return delServidor;
  if (e?.code === 'ERR_NETWORK' || e?.code === 'ECONNABORTED') return 'La conexión es muy lenta o inestable';
  return e?.message || 'Error desconocido';
}

/* ---------- Acciones del técnico: se guardan local primero y se envían después ---------- */

export async function cambiarEstadoLocal(servicio, estado) {
  const ts = new Date().toISOString();
  await db.transaction('rw', db.servicios, db.cola, async () => {
    await db.servicios.update(servicio.id, { estado, updated_at: ts });
    await db.cola.add({
      id: uuid(),
      tipo: 'cambio_estado',
      creado: Date.now(),
      error: null,
      payload: { servicioId: servicio.id, estado, ts },
    });
  });
  sincronizar().catch(() => {});
}

export async function encolarRegistro(servicioId, detalle) {
  const client_uuid = uuid();
  await db.cola.add({
    id: client_uuid,
    tipo: 'registro',
    creado: Date.now(),
    error: null,
    payload: { servicioId, client_uuid, detalle, creado_en: new Date().toISOString() },
  });
  sincronizar().catch(() => {});
}

/** Guarda la foto (Blob) y la acción en la cola. La subida la hace sincronizar(). */
export async function encolarEvidencia(servicio, blob, id) {
  const storage_path = `evidencias/${servicio.cliente_id}/${servicio.id}/${id}.jpg`;
  await db.transaction('rw', db.fotos, db.cola, async () => {
    await db.fotos.add({ id, servicioId: servicio.id, blob });
    await db.cola.add({
      id,
      tipo: 'evidencia',
      creado: Date.now(),
      error: null,
      payload: {
        servicioId: servicio.id,
        client_uuid: id,
        storage_path,
        mime_type: 'image/jpeg',
        tamano_bytes: blob.size,
      },
    });
  });
}

/* ---------- Caché de la agenda ---------- */

/** Guarda la agenda del servidor (rango de fechas) sin pisar cambios de estado que aún no se han enviado. */
export async function guardarAgenda(desde, hasta, filas) {
  const pendientes = new Map();
  const cola = await db.cola.where('tipo').equals('cambio_estado').sortBy('creado');
  for (const it of cola) pendientes.set(Number(it.payload.servicioId), it.payload);

  const rows = filas.map((s) => {
    const id = Number(s.id); // PostgreSQL devuelve BIGINT como texto: se normaliza a número
    const p = pendientes.get(id);
    return {
      ...s,
      id,
      cliente_id: Number(s.cliente_id),
      fecha: fechaLocal(s.fecha_programada),
      ...(p ? { estado: p.estado, updated_at: p.ts } : {}),
    };
  });

  await db.transaction('rw', db.servicios, async () => {
    await db.servicios.where('fecha').between(desde, hasta, true, true).delete();
    await db.servicios.bulkPut(rows);
  });
}

/* ---------- Sincronización ---------- */

/**
 * Envía la cola al backend. Nunca corre dos veces a la vez.
 * Para las fotos: primero las sube a Supabase y luego manda los metadatos a /api/sync.
 */
export async function sincronizar(opts = {}) {
  while (enCurso) await enCurso.catch(() => {});
  if (!navigator.onLine) return { enviado: false, motivo: 'offline' };
  enCurso = ejecutar(opts).finally(() => {
    enCurso = null;
  });
  return enCurso;
}

async function ejecutar({ onProgress } = {}) {
  try {
    const items = await db.cola.orderBy('creado').toArray();
    if (items.length === 0) return { enviado: true, cantidad: 0 };

    const listos = [];
    for (const it of items) {
      if (it.tipo === 'evidencia' && !it.subida) {
        const foto = await db.fotos.get(it.id);
        if (!foto) {
          await db.cola.delete(it.id); // la foto ya no existe: se descarta la acción
          continue;
        }
        try {
          await subirFoto(foto.blob, it.payload.servicioId, it.id, (p) => onProgress?.(it.id, p));
          await db.cola.update(it.id, { subida: true, error: null });
        } catch (e) {
          // Si una subida anterior sí llegó a Supabase pero no se alcanzó a registrar, ya no hay que subirla otra vez
          if (/already exists|ya existe/i.test(textoError(e))) {
            await db.cola.update(it.id, { subida: true, error: null });
          } else {
            await db.cola.update(it.id, { error: textoError(e) });
            continue; // queda en la cola para reintentar
          }
        }
      }
      listos.push(it);
    }

    if (listos.length === 0) return { enviado: false, motivo: 'sin_listos' };

    let resultados;
    try {
      const acciones = listos.map(({ id, tipo, payload }) => ({ id, tipo, payload }));
      const { data } = await api.post('/sync', { acciones });
      resultados = data.resultados;
    } catch {
      return { enviado: false, motivo: 'sin_servidor' }; // todo se queda en la cola
    }

    for (const r of resultados) {
      if (r.ok || r.reintentable === false) {
        await db.cola.delete(r.id);
        await db.fotos.delete(r.id);
        if (!r.ok) console.warn('Acción descartada por el servidor:', r);
      } else {
        await db.cola.update(r.id, { error: r.error });
      }
    }

    window.dispatchEvent(new Event('sync-done'));
    return { enviado: true, cantidad: resultados.length };
  } catch (e) {
    console.error('Error al sincronizar:', e);
    return { enviado: false, motivo: 'error' };
  }
}

/** Dispara la sincronización al reconectar, al volver a la app y cada 30 s si hay pendientes. */
export function iniciarSync() {
  const intentar = () => {
    if (navigator.onLine) sincronizar().catch(() => {});
  };
  const alVolver = () => {
    if (!document.hidden) intentar();
  };
  window.addEventListener('online', intentar);
  document.addEventListener('visibilitychange', alVolver);
  const timer = setInterval(async () => {
    if ((await db.cola.count()) > 0) intentar();
  }, 30000);
  intentar();

  return () => {
    window.removeEventListener('online', intentar);
    document.removeEventListener('visibilitychange', alVolver);
    clearInterval(timer);
  };
}
