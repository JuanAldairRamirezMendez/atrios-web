import { HttpError } from './errors.js';
import { crearUrlSubida, nombreBucket, referenciaObjeto } from './storage.js';

/** Verifica que el servicio exista y sea del técnico. Devuelve { id, cliente_id }. */
async function obtenerServicioPropio(client, tecnicoId, servicioId) {
  const { rows } = await client.query(
    'SELECT id, cliente_id FROM servicios WHERE id = $1 AND tecnico_id = $2',
    [servicioId, tecnicoId]
  );
  if (!rows[0]) throw new HttpError(404, 'Servicio no encontrado');
  return rows[0];
}

/**
 * HU-03: cambiar estado.
 * - Siempre guarda el evento en servicio_estado_historial (trazabilidad).
 * - Solo actualiza servicios.estado si el cambio es más reciente que el último
 *   (regla "gana el timestamp más reciente", útil con acciones offline).
 */
export async function cambiarEstado(client, tecnicoId, servicioId, { estado, ts }) {
  const servicio = await obtenerServicioPropio(client, tecnicoId, servicioId);
  const cambiadoEn = ts ?? new Date().toISOString();

  await client.query(
    `INSERT INTO servicio_estado_historial (servicio_id, estado, cambiado_en)
     VALUES ($1, $2, $3)`,
    [servicioId, estado, cambiadoEn]
  );

  const upd = await client.query(
    `UPDATE servicios SET estado = $1, updated_at = $2
     WHERE id = $3 AND updated_at <= $2`,
    [estado, cambiadoEn, servicioId]
  );

  await client.query(
    `INSERT INTO crm_historial (cliente_id, servicio_id, tipo, descripcion, creado_en)
     VALUES ($1, $2, 'cambio_estado', $3, $4)`,
    [servicio.cliente_id, servicioId, `Estado cambiado a "${estado}"`, cambiadoEn]
  );

  return { servicioId, estado, aplicado: upd.rowCount > 0 };
}

/** HU-03: registrar lo realizado en la atención. Idempotente por client_uuid. */
export async function guardarRegistro(client, tecnicoId, servicioId, data) {
  const servicio = await obtenerServicioPropio(client, tecnicoId, servicioId);
  const creadoEn = data.creado_en ?? new Date().toISOString();

  const ins = await client.query(
    `INSERT INTO registros_atencion (client_uuid, servicio_id, detalle, creado_en)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (client_uuid) DO NOTHING
     RETURNING id`,
    [data.client_uuid, servicioId, data.detalle, creadoEn]
  );

  // Si ya existía (reintento), no se duplica ni el registro ni el historial
  if (ins.rowCount === 0) return { duplicado: true };

  await client.query(
    `INSERT INTO crm_historial (cliente_id, servicio_id, tipo, referencia_id, descripcion, creado_en)
     VALUES ($1, $2, 'registro', $3, $4, $5)`,
    [servicio.cliente_id, servicioId, ins.rows[0].id, data.detalle.slice(0, 500), creadoEn]
  );

  return { id: ins.rows[0].id, duplicado: false };
}

/** Ruta única de cada foto: indexada por cliente (criterio de HU-04). */
export const rutaEvidencia = (clienteId, servicioId, uuid) =>
  `evidencias/${clienteId}/${servicioId}/${uuid}.jpg`;

/**
 * HU-04: autoriza la subida de una foto. El cliente_id sale de la BD, así que el técnico
 * solo puede subir a servicios propios y a la ruta que le corresponde.
 * Devuelve la ruta y un token temporal para subir directo al almacenamiento.
 */
export async function prepararSubidaEvidencia(db, tecnicoId, servicioId, clientUuid) {
  const servicio = await obtenerServicioPropio(db, tecnicoId, servicioId);
  const path = rutaEvidencia(servicio.cliente_id, servicioId, clientUuid);
  const { token } = await crearUrlSubida(path);
  return { bucket: nombreBucket(), path, token };
}

/**
 * HU-04: guardar metadatos de la evidencia + historial CRM.
 * Se llama dentro de una transacción: o se guardan ambos o ninguno.
 */
export async function guardarEvidencia(client, tecnicoId, servicioId, data) {
  const servicio = await obtenerServicioPropio(client, tecnicoId, servicioId);

  const esperada = rutaEvidencia(servicio.cliente_id, servicioId, data.client_uuid);
  if (data.storage_path !== esperada) {
    throw new HttpError(400, `storage_path inválido: debe ser "${esperada}"`);
  }

  const ins = await client.query(
    `INSERT INTO evidencias
       (client_uuid, cliente_id, servicio_id, storage_path, url, mime_type, tamano_bytes)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (client_uuid) DO NOTHING
     RETURNING id, subido_en`,
    [data.client_uuid, servicio.cliente_id, servicioId, data.storage_path,
     referenciaObjeto(data.storage_path), data.mime_type, data.tamano_bytes ?? null]
  );

  if (ins.rowCount === 0) return { duplicado: true };

  await client.query(
    `INSERT INTO crm_historial (cliente_id, servicio_id, tipo, referencia_id, descripcion)
     VALUES ($1, $2, 'evidencia', $3, $4)`,
    [servicio.cliente_id, servicioId, ins.rows[0].id, `Evidencia fotográfica: ${data.storage_path}`]
  );

  return { id: ins.rows[0].id, subido_en: ins.rows[0].subido_en, duplicado: false };
}
