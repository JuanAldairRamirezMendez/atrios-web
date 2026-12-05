import { Router } from 'express';
import { z } from 'zod';
import { pool, withTx } from '../db.js';
import { HttpError } from '../lib/errors.js';
import { cambioEstadoSchema, registroSchema, evidenciaSchema, firmaSchema } from '../lib/schemas.js';
import { cambiarEstado, guardarRegistro, guardarEvidencia, prepararSubidaEvidencia } from '../lib/acciones.js';
import { conUrlsFirmadas } from '../lib/storage.js';

const router = Router();
const TZ = process.env.APP_TIMEZONE || 'America/Lima';

const idParam = z.coerce.number().int().positive();
const fechaQuery = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa el formato YYYY-MM-DD');

// GET /api/servicios?fecha=YYYY-MM-DD            -> servicios de un día
// GET /api/servicios?desde=YYYY-MM-DD&hasta=...  -> servicios de un rango (máx. 31 días)
router.get('/', async (req, res, next) => {
  try {
    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: TZ }); // YYYY-MM-DD
    const q = z
      .object({
        fecha: fechaQuery.optional(),
        desde: fechaQuery.optional(),
        hasta: fechaQuery.optional(),
      })
      .parse(req.query);

    const desde = q.desde ?? q.fecha ?? hoy;
    const hasta = q.hasta ?? q.fecha ?? desde;

    const dias = (Date.parse(hasta) - Date.parse(desde)) / 86400000;
    if (!(dias >= 0)) throw new HttpError(400, '"hasta" no puede ser anterior a "desde"');
    if (dias > 31) throw new HttpError(400, 'El rango máximo es de 31 días');

    const { rows } = await pool.query(
      `SELECT s.id, s.descripcion, s.direccion, s.latitud, s.longitud,
              s.fecha_programada, s.estado, s.updated_at,
              c.id AS cliente_id, c.nombre AS cliente_nombre, c.telefono AS cliente_telefono
         FROM servicios s
         JOIN clientes c ON c.id = s.cliente_id
        WHERE s.tecnico_id = $1
          AND s.fecha_programada >= ($2::date)::timestamp AT TIME ZONE $4::text
          AND s.fecha_programada <  (($3::date) + 1)::timestamp AT TIME ZONE $4::text
        ORDER BY s.fecha_programada`,
      [req.tecnicoId, desde, hasta, TZ]
    );

    res.json({ desde, hasta, fecha: desde, servicios: rows });
  } catch (err) {
    next(err);
  }
});

// GET /api/servicios/:id  -> detalle con registros de atención y evidencias
router.get('/:id', async (req, res, next) => {
  try {
    const id = idParam.parse(req.params.id);

    const { rows } = await pool.query(
      `SELECT s.*, c.nombre AS cliente_nombre, c.telefono AS cliente_telefono
         FROM servicios s JOIN clientes c ON c.id = s.cliente_id
        WHERE s.id = $1 AND s.tecnico_id = $2`,
      [id, req.tecnicoId]
    );
    if (!rows[0]) throw new HttpError(404, 'Servicio no encontrado');

    const [registros, evidencias] = await Promise.all([
      pool.query(
        'SELECT id, detalle, creado_en FROM registros_atencion WHERE servicio_id = $1 ORDER BY creado_en',
        [id]
      ),
      pool.query(
        'SELECT id, url, storage_path, subido_en FROM evidencias WHERE servicio_id = $1 ORDER BY subido_en',
        [id]
      ),
    ]);

    res.json({ ...rows[0], registros: registros.rows, evidencias: await conUrlsFirmadas(evidencias.rows) });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/servicios/:id/estado
router.patch('/:id/estado', async (req, res, next) => {
  try {
    const id = idParam.parse(req.params.id);
    const body = cambioEstadoSchema.parse(req.body);
    const result = await withTx((client) => cambiarEstado(client, req.tecnicoId, id, body));
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// POST /api/servicios/:id/registros
router.post('/:id/registros', async (req, res, next) => {
  try {
    const id = idParam.parse(req.params.id);
    const body = registroSchema.parse(req.body);
    const result = await withTx((client) => guardarRegistro(client, req.tecnicoId, id, body));
    res.status(result.duplicado ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
});

// POST /api/servicios/:id/evidencias/firma  (HU-04: permiso temporal para subir una foto)
router.post('/:id/evidencias/firma', async (req, res, next) => {
  try {
    const id = idParam.parse(req.params.id);
    const { client_uuid } = firmaSchema.parse(req.body);
    res.json(await prepararSubidaEvidencia(pool, req.tecnicoId, id, client_uuid));
  } catch (err) {
    next(err);
  }
});

// POST /api/servicios/:id/evidencias  (HU-04: metadatos + historial CRM en una transacción)
router.post('/:id/evidencias', async (req, res, next) => {
  try {
    const id = idParam.parse(req.params.id);
    const body = evidenciaSchema.parse(req.body);
    const result = await withTx((client) => guardarEvidencia(client, req.tecnicoId, id, body));
    res.status(result.duplicado ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
