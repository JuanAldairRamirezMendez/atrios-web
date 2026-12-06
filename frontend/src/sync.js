import { db } from './db';
import api from './api';
import { blobABase64 } from './imagen';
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
      payload: { servicioId: String(servicio.id), estado, ts },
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
    payload: {
      servicioId: String(servicioId),
      client_uuid,
      detalle,
      creado_en: new Date().toISOString(),
    },
  });
  sincronizar().catch(() => {});
}

/** Guarda la foto (Blob) y la acción en la cola. La subida la hace sincronizar(). */
export async function encolarEvidencia(servicio, blob, id, { filename, nota } = {}) {
  await db.transaction('rw', db.fotos, db.cola, async () => {
    await db.fotos.add({ id, servicioId: String(servicio.id), blob });
    await db.cola.add({
      id,
      tipo: 'evidencia',
      creado: Date.now(),
      error: null,
      payload: {
        servicioId: String(servicio.id),
        client_uuid: id,
        filename: filename || `evidencia-${id}.jpg`,
        mime_type: blob.type || 'image/jpeg',
        ...(nota ? { nota } : {}),
      },
    });
  });
}

/* ---------- Caché de la agenda ---------- */

/** Guarda la agenda del servidor (rango de fechas) sin pisar cambios de estado que aún no se han enviado. */
export async function guardarAgenda(desde, hasta, filas) {
  const pendientes = new Map();
  const cola = await db.cola.where('tipo').equals('cambio_estado').sortBy('creado');
  for (const it of cola) pendientes.set(String(it.payload.servicioId), it.payload);

  const rows = filas
    .map((s) => {
      const id = String(s.id);
      const p = pendientes.get(id);
      return {
        ...s,
        id,
        cliente_id: s.cliente_id != null ? String(s.cliente_id) : null,
        // El backend ya calcula `fecha_local` en America/Lima; el fallback
        // mantiene compatibilidad con respuestas antiguas.
        fecha: s.fecha_local ?? (s.fecha_programada ? fechaLocal(s.fecha_programada) : null),
        ...(p ? { estado: p.estado, updated_at: p.ts } : {}),
      };
    });

  // Las órdenes sin fecha no pertenecen a la semana, pero deben conservarse
  // para la pestaña "Sin programar".
  const dentro = rows.filter((s) => !s.fecha || (s.fecha >= desde && s.fecha <= hasta));

  await db.transaction('rw', db.servicios, async () => {
    await db.servicios.where('fecha').between(desde, hasta, true, true).delete();
    await db.servicios.bulkPut(dentro);
  });
}

/* ---------- Sincronización ---------- */

/**
 * Envía la cola al backend. Nunca corre dos veces a la vez.
 * - Estado y notas: se agrupan en POST /api/sync.
 * - Evidencias: se envían una por una a POST /api/servicios/:id/evidencias
 *   (el backend las guarda en EspoCRM Attachment o en Supabase en modo demo).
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
      if (it.tipo !== 'evidencia') {
        listos.push(it);
        continue;
      }

      const foto = await db.fotos.get(it.id);
      if (!foto) {
        await db.cola.delete(it.id); // la foto ya no existe: se descarta la acción
        continue;
      }

      onProgress?.(it.id, 0);
      try {
        const data_base64 = await blobABase64(foto.blob);
        await api.post(
          `/servicios/${it.payload.servicioId}/evidencias`,
          {
            client_uuid: it.payload.client_uuid,
            filename: it.payload.filename,
            mime_type: it.payload.mime_type,
            nota: it.payload.nota,
            data_base64,
          },
          {
            timeout: 60000, // las fotos pueden tardar más que una petición normal
            onUploadProgress: (evt) => {
              if (evt.total) onProgress?.(it.id, Math.round((evt.loaded / evt.total) * 100));
            },
          }
        );
        onProgress?.(it.id, 100);
        await db.cola.delete(it.id);
        await db.fotos.delete(it.id);
      } catch (e) {
        const status = e?.response?.status;
        // 4xx (salvo timeout/rate limit) no se arregla reintentando.
        const permanente = status && status >= 400 && status < 500 && status !== 408 && status !== 429;
        if (permanente) {
          await db.cola.delete(it.id);
          await db.fotos.delete(it.id);
          console.warn('Evidencia descartada por el servidor:', e.response?.data?.error || e.message);
        } else {
          await db.cola.update(it.id, { error: textoError(e) });
        }
      }
    }

    if (listos.length > 0) {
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
          if (!r.ok) console.warn('Acción descartada por el servidor:', r);
        } else {
          await db.cola.update(r.id, { error: r.error });
        }
      }
    }

    window.dispatchEvent(new Event('sync-done'));
    return { enviado: true, cantidad: items.length };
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
