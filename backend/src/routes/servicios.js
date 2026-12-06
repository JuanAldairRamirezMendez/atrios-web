import { Router } from 'express';
import { z } from 'zod';
import { HttpError } from '../lib/errors.js';
import { idSchema, estadoSchema, registroSchema, evidenciaSchema } from '../lib/schemas.js';
import {
  listarOrdenes,
  obtenerOrden,
  cambiarEstado,
  guardarRegistro,
  guardarEvidencia,
} from '../lib/ordenes.js';

const router = Router();
const TZ = process.env.APP_TIMEZONE || 'America/Lima';

const fechaQuery = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa el formato YYYY-MM-DD');

// GET /api/servicios?fecha=YYYY-MM-DD            -> órdenes de un día
// GET /api/servicios?desde=YYYY-MM-DD&hasta=...  -> órdenes de un rango (máx. 31 días)
router.get('/', async (req, res, next) => {
  try {
    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: TZ }); // YYYY-MM-DD
    const q = z
      .object({
        fecha: fechaQuery.optional(),
        desde: fechaQuery.optional(),
        hasta: fechaQuery.optional(),
        // Las órdenes sin fecha no pertenecen a ninguna semana. Se piden
        // aparte para mostrarlas en la pestaña "Sin programar".
        incluirSinFecha: z.enum(['0', '1', 'true', 'false']).optional(),
      })
      .parse(req.query);

    const desde = q.desde ?? q.fecha ?? hoy;
    const hasta = q.hasta ?? q.fecha ?? desde;

    const dias = (Date.parse(hasta) - Date.parse(desde)) / 86400000;
    if (!(dias >= 0)) throw new HttpError(400, '"hasta" no puede ser anterior a "desde"');
    if (dias > 31) throw new HttpError(400, 'El rango máximo es de 31 días');

    const incluirSinFecha = q.incluirSinFecha === '1' || q.incluirSinFecha === 'true';
    const servicios = await listarOrdenes(req.tecnicoId, { desde, hasta, incluirSinFecha });
    res.json({ desde, hasta, fecha: desde, incluirSinFecha, servicios });
  } catch (err) {
    next(err);
  }
});

// GET /api/servicios/:id -> detalle con notas (registros) y evidencias
router.get('/:id', async (req, res, next) => {
  try {
    const id = idSchema.parse(req.params.id);
    res.json(await obtenerOrden(req.tecnicoId, id));
  } catch (err) {
    next(err);
  }
});

// PATCH /api/servicios/:id/estado
router.patch('/:id/estado', async (req, res, next) => {
  try {
    const id = idSchema.parse(req.params.id);
    const body = estadoSchema.parse(req.body);
    res.json(await cambiarEstado(req.tecnicoId, id, body));
  } catch (err) {
    next(err);
  }
});

// POST /api/servicios/:id/registros
router.post('/:id/registros', async (req, res, next) => {
  try {
    const id = idSchema.parse(req.params.id);
    const body = registroSchema.parse(req.body);
    const result = await guardarRegistro(req.tecnicoId, id, body);
    res.status(result.duplicado ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
});

// POST /api/servicios/:id/evidencias
// Recibe la imagen en base64 y el backend la guarda en EspoCRM (Attachment)
// o en Supabase Storage si EspoCRM no está configurado.
router.post('/:id/evidencias', async (req, res, next) => {
  try {
    const id = idSchema.parse(req.params.id);
    const body = evidenciaSchema.parse(req.body);
    const result = await guardarEvidencia(req.tecnicoId, id, body);
    res.status(result.duplicado ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
