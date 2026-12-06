import { pool, withTx } from '../db.js';
import { HttpError } from './errors.js';
import {
  espoHabilitado,
  listarWorkOrders,
  obtenerWorkOrder,
  actualizarEstadoWorkOrder,
  crearNota,
  listarNotas,
  crearAdjunto,
  listarAdjuntos,
  mapWorkOrder,
  tipoFechaWorkOrder,
} from './espo.js';
import { espoDateTime } from './fechas.js';
import { puedeTransicionar, normalizarEstado, ETIQUETAS } from './estados.js';
import { resolverEspoUserId } from './tecnicos.js';
import { subirObjeto, referenciaObjeto, conUrlsFirmadas } from './storage.js';
import { firmar } from './firmas.js';

const TZ = process.env.APP_TIMEZONE || 'America/Lima';
const TZ_OFFSET = process.env.APP_TZ_OFFSET || '-05:00';

/**
 * Fuente de verdad de las órdenes:
 *  - "espocrm": WorkOrder/Account/Contact/User/Attachment desde EspoCRM.
 *  - "local":   modo demo si EspoCRM no está configurado (no se pierde la app).
 */
export const modo = () => (espoHabilitado() ? 'espocrm' : 'local');

/* --------------------------- Utilidades ---------------------------- */

function limpiarBase64(valor) {
  const texto = String(valor || '');
  const i = texto.indexOf('base64,');
  return i >= 0 ? texto.slice(i + 7) : texto;
}

function urlAdjunto(id) {
  const { exp, sig } = firmar(id);
  return `/api/adjuntos/${encodeURIComponent(id)}?exp=${exp}&sig=${encodeURIComponent(sig)}`;
}

async function obtenerServicioPropio(tecnicoId, servicioId) {
  const { rows } = await pool.query(
    'SELECT id, cliente_id, estado FROM servicios WHERE id = $1 AND tecnico_id = $2',
    [servicioId, tecnicoId]
  );
  if (!rows[0]) throw new HttpError(404, 'Servicio no encontrado');
  return rows[0];
}

/** Verifica que la WorkOrder exista y esté asignada al técnico autenticado. */
async function obtenerWorkOrderPropia(tecnicoId, ordenId) {
  const espoUserId = await resolverEspoUserId(tecnicoId);
  const orden = await obtenerWorkOrder(ordenId);
  if (!orden || String(orden.assignedUserId) !== String(espoUserId)) {
    throw new HttpError(404, 'Orden de trabajo no encontrada');
  }
  return orden;
}

function mapLocal(row) {
  return {
    id: String(row.id),
    number: null,
    descripcion: row.descripcion,
    descripcion_trabajo: null,
    instrucciones: null,
    direccion: row.direccion,
    fecha_programada: row.fecha_programada,
    estado: normalizarEstado(row.estado),
    prioridad: null,
    cliente_id: row.cliente_id != null ? String(row.cliente_id) : null,
    cliente_nombre: row.cliente_nombre ?? 'Cliente',
    cliente_telefono: row.cliente_telefono ?? null,
    contacto_nombre: null,
    tecnico_id: row.tecnico_id != null ? String(row.tecnico_id) : null,
    tecnico_nombre: row.tecnico_nombre ?? null,
    oportunidad: null,
    latitud: row.latitud,
    longitud: row.longitud,
    updated_at: row.updated_at,
  };
}

/* ----------------------------- Lectura ----------------------------- */

export async function listarOrdenes(tecnicoId, { desde, hasta, incluirSinFecha = false }) {
  if (modo() === 'espocrm') {
    const espoUserId = await resolverEspoUserId(tecnicoId);
    // Si el campo es `date` se filtra por día; si es `datetime`, por instante UTC.
    const porDia = tipoFechaWorkOrder() === 'date';
    const desdeFiltro = porDia
      ? desde
      : espoDateTime(new Date(`${desde}T00:00:00${TZ_OFFSET}`));
    const hastaFiltro = porDia
      ? hasta
      : espoDateTime(new Date(`${hasta}T23:59:59${TZ_OFFSET}`));

    const lista = await listarWorkOrders({
      espoUserId,
      desde: desdeFiltro,
      hasta: hastaFiltro,
      incluirSinFecha,
    });
    return lista.map((w) => mapWorkOrder(w));
  }

  const { rows } = await pool.query(
    `SELECT s.id, s.tecnico_id, s.descripcion, s.direccion, s.latitud, s.longitud,
            s.fecha_programada, s.estado, s.updated_at,
            c.id AS cliente_id, c.nombre AS cliente_nombre, c.telefono AS cliente_telefono
       FROM servicios s
       JOIN clientes c ON c.id = s.cliente_id
      WHERE s.tecnico_id = $1
        AND s.fecha_programada >= ($2::date)::timestamp AT TIME ZONE $4::text
        AND s.fecha_programada <  (($3::date) + 1)::timestamp AT TIME ZONE $4::text
      ORDER BY s.fecha_programada`,
    [tecnicoId, desde, hasta, TZ]
  );
  return rows.map(mapLocal);
}

export async function obtenerOrden(tecnicoId, ordenId) {
  if (modo() === 'espocrm') {
    const orden = await obtenerWorkOrderPropia(tecnicoId, ordenId);
    const [notas, adjuntos, metas] = await Promise.all([
      listarNotas(ordenId),
      listarAdjuntos(ordenId),
      pool.query(
        `SELECT e.espo_attachment_id, t.nombre AS subido_por
           FROM evidencias e
           LEFT JOIN tecnicos t ON t.id = e.tecnico_id
          WHERE e.servicio_id = $1 AND e.espo_attachment_id IS NOT NULL`,
        [String(ordenId)]
      ),
    ]);
    const porAdjunto = new Map(metas.rows.map((m) => [m.espo_attachment_id, m.subido_por]));

    return {
      ...mapWorkOrder(orden),
      registros: notas
        .filter((n) => n.post)
        .map((n) => ({ id: n.id, detalle: n.post, creado_en: n.createdAt })),
      evidencias: adjuntos.map((a) => ({
        id: a.id,
        nombre: a.name,
        mime_type: a.type,
        subido_en: a.createdAt,
        subido_por: porAdjunto.get(a.id) ?? null,
        url: urlAdjunto(a.id),
      })),
    };
  }

  const servicio = await obtenerServicioPropio(tecnicoId, ordenId);
  const { rows } = await pool.query(
    `SELECT s.*, c.nombre AS cliente_nombre, c.telefono AS cliente_telefono
       FROM servicios s JOIN clientes c ON c.id = s.cliente_id
      WHERE s.id = $1 AND s.tecnico_id = $2`,
    [ordenId, tecnicoId]
  );
  if (!rows[0]) throw new HttpError(404, 'Servicio no encontrado');

  const [registros, evidencias] = await Promise.all([
    pool.query(
      'SELECT id, detalle, creado_en FROM registros_atencion WHERE servicio_id = $1 ORDER BY creado_en',
      [String(servicio.id)]
    ),
    pool.query(
      `SELECT e.id, e.url, e.storage_path, e.nombre, e.mime_type, e.subido_en,
              t.nombre AS subido_por
         FROM evidencias e
         LEFT JOIN tecnicos t ON t.id = e.tecnico_id
        WHERE e.servicio_id = $1
        ORDER BY e.subido_en`,
      [String(servicio.id)]
    ),
  ]);

  return {
    ...mapLocal(rows[0]),
    registros: registros.rows,
    evidencias: await conUrlsFirmadas(evidencias.rows),
  };
}

/* ---------------------------- Escritura ---------------------------- */

export async function cambiarEstado(tecnicoId, ordenId, { estado, ts }) {
  if (modo() === 'espocrm') {
    const orden = await obtenerWorkOrderPropia(tecnicoId, ordenId);
    const actual = normalizarEstado(orden.status);

    if (actual === estado) return { ordenId, estado, aplicado: true };
    if (!puedeTransicionar(actual, estado)) {
      throw new HttpError(
        409,
        `Transición no permitida: ${ETIQUETAS[actual] ?? actual} → ${ETIQUETAS[estado] ?? estado}`
      );
    }

    await actualizarEstadoWorkOrder(ordenId, estado);
    return { ordenId, estado, aplicado: true };
  }

  return withTx(async (client) => {
    const { rows } = await client.query(
      'SELECT id, estado FROM servicios WHERE id = $1 AND tecnico_id = $2 FOR UPDATE',
      [ordenId, tecnicoId]
    );
    if (!rows[0]) throw new HttpError(404, 'Servicio no encontrado');

    const actual = normalizarEstado(rows[0].estado);
    if (actual === estado) return { ordenId, estado, aplicado: true };
    if (!puedeTransicionar(actual, estado)) {
      throw new HttpError(
        409,
        `Transición no permitida: ${ETIQUETAS[actual] ?? actual} → ${ETIQUETAS[estado] ?? estado}`
      );
    }

    const cambiadoEn = ts ?? new Date().toISOString();
    await client.query(
      `INSERT INTO servicio_estado_historial (servicio_id, estado, cambiado_en)
       VALUES ($1, $2, $3)`,
      [String(ordenId), estado, cambiadoEn]
    );
    await client.query('UPDATE servicios SET estado = $1, updated_at = $2 WHERE id = $3', [
      estado,
      cambiadoEn,
      ordenId,
    ]);

    return { ordenId, estado, aplicado: true };
  });
}

export async function guardarRegistro(tecnicoId, ordenId, data) {
  const creadoEn = data.creado_en ?? new Date().toISOString();

  if (modo() === 'espocrm') {
    await obtenerWorkOrderPropia(tecnicoId, ordenId);

    // Idempotencia: se reserva el client_uuid antes de llamar a EspoCRM.
    const ins = await pool.query(
      `INSERT INTO registros_atencion (client_uuid, servicio_id, detalle, creado_en)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (client_uuid) DO NOTHING
       RETURNING id`,
      [data.client_uuid, String(ordenId), data.detalle, creadoEn]
    );

    if (ins.rowCount === 0) {
      const { rows } = await pool.query(
        'SELECT espo_note_id FROM registros_atencion WHERE client_uuid = $1',
        [data.client_uuid]
      );
      return { duplicado: true, espo_note_id: rows[0]?.espo_note_id ?? null };
    }

    let nota;
    try {
      nota = await crearNota({ workOrderId: ordenId, texto: data.detalle });
    } catch (err) {
      // Si EspoCRM falla, se libera la reserva para permitir el reintento.
      await pool.query('DELETE FROM registros_atencion WHERE id = $1', [ins.rows[0].id]);
      throw err;
    }

    await pool.query('UPDATE registros_atencion SET espo_note_id = $1 WHERE id = $2', [
      nota.id,
      ins.rows[0].id,
    ]);
    return { id: nota.id, espo_note_id: nota.id, duplicado: false };
  }

  const servicio = await obtenerServicioPropio(tecnicoId, ordenId);
  return withTx(async (client) => {
    const ins = await client.query(
      `INSERT INTO registros_atencion (client_uuid, servicio_id, detalle, creado_en)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (client_uuid) DO NOTHING
       RETURNING id`,
      [data.client_uuid, String(servicio.id), data.detalle, creadoEn]
    );
    if (ins.rowCount === 0) return { duplicado: true };
    return { id: ins.rows[0].id, duplicado: false };
  });
}

export async function guardarEvidencia(tecnicoId, ordenId, data) {
  const base64 = limpiarBase64(data.data_base64);
  const buffer = Buffer.from(base64, 'base64');
  if (buffer.length === 0) throw new HttpError(400, 'La imagen está vacía');
  if (buffer.length > 25 * 1024 * 1024) throw new HttpError(413, 'La imagen supera el límite de 25 MB');

  const nombre = data.filename || `evidencia-${data.client_uuid}.jpg`;

  if (modo() === 'espocrm') {
    await obtenerWorkOrderPropia(tecnicoId, ordenId);

    const ya = await pool.query(
      'SELECT espo_attachment_id FROM evidencias WHERE client_uuid = $1',
      [data.client_uuid]
    );
    if (ya.rows[0]) return { duplicado: true, espo_attachment_id: ya.rows[0].espo_attachment_id };

    const adjunto = await crearAdjunto({
      workOrderId: ordenId,
      nombre,
      mime: data.mime_type,
      base64,
    });

    await pool.query(
      `INSERT INTO evidencias
         (client_uuid, tecnico_id, servicio_id, espo_attachment_id, nombre, mime_type, tamano_bytes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (client_uuid) DO NOTHING`,
      [data.client_uuid, tecnicoId, String(ordenId), adjunto.id, nombre, data.mime_type, buffer.length]
    );

    if (data.nota) {
      await crearNota({
        workOrderId: ordenId,
        texto: `Evidencia adjunta (${nombre}): ${data.nota}`,
      });
    }

    return { id: adjunto.id, espo_attachment_id: adjunto.id, duplicado: false };
  }

  const servicio = await obtenerServicioPropio(tecnicoId, ordenId);
  const path = `evidencias/${servicio.cliente_id}/${servicio.id}/${data.client_uuid}.jpg`;
  await subirObjeto(path, buffer, data.mime_type);

  const ins = await pool.query(
    `INSERT INTO evidencias
       (client_uuid, cliente_id, tecnico_id, servicio_id, storage_path, url, nombre, mime_type, tamano_bytes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (client_uuid) DO NOTHING
     RETURNING id, subido_en`,
    [
      data.client_uuid,
      servicio.cliente_id,
      tecnicoId,
      String(servicio.id),
      path,
      referenciaObjeto(path),
      nombre,
      data.mime_type,
      buffer.length,
    ]
  );

  if (ins.rowCount === 0) return { duplicado: true };
  return { id: ins.rows[0].id, subido_en: ins.rows[0].subido_en, duplicado: false };
}
