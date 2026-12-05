import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db.js';
import { conUrlsFirmadas } from '../lib/storage.js';

const router = Router();
const idParam = z.coerce.number().int().positive();

// GET /api/clientes/:id/evidencias
// Solo devuelve evidencias de clientes que el técnico atiende (o atendió).
router.get('/:id/evidencias', async (req, res, next) => {
  try {
    const clienteId = idParam.parse(req.params.id);

    const { rows } = await pool.query(
      `SELECT e.id, e.servicio_id, e.url, e.storage_path, e.mime_type, e.subido_en
         FROM evidencias e
        WHERE e.cliente_id = $1
          AND EXISTS (SELECT 1 FROM servicios s
                       WHERE s.cliente_id = e.cliente_id AND s.tecnico_id = $2)
        ORDER BY e.subido_en DESC`,
      [clienteId, req.tecnicoId]
    );

    res.json({ cliente_id: clienteId, evidencias: await conUrlsFirmadas(rows) });
  } catch (err) {
    next(err);
  }
});

// GET /api/clientes/:id/historial  -> historial CRM
router.get('/:id/historial', async (req, res, next) => {
  try {
    const clienteId = idParam.parse(req.params.id);

    const { rows } = await pool.query(
      `SELECT h.id, h.servicio_id, h.tipo, h.referencia_id, h.descripcion, h.creado_en
         FROM crm_historial h
        WHERE h.cliente_id = $1
          AND EXISTS (SELECT 1 FROM servicios s
                       WHERE s.cliente_id = h.cliente_id AND s.tecnico_id = $2)
        ORDER BY h.creado_en DESC
        LIMIT 200`,
      [clienteId, req.tecnicoId]
    );

    res.json({ cliente_id: clienteId, historial: rows });
  } catch (err) {
    next(err);
  }
});

export default router;
