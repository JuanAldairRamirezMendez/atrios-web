import { Router } from 'express';
import { withTx } from '../db.js';
import { HttpError } from '../lib/errors.js';
import { syncSchema } from '../lib/schemas.js';
import { cambiarEstado, guardarRegistro, guardarEvidencia } from '../lib/acciones.js';

const router = Router();

/**
 * POST /api/sync
 * Body: { acciones: [{ id, tipo, payload }, ...] }
 * Procesa en orden, cada acción en su propia transacción.
 * Responde qué acciones salieron bien para que el frontend borre solo esas de su cola.
 */
router.post('/', async (req, res, next) => {
  try {
    const { acciones } = syncSchema.parse(req.body);
    const resultados = [];

    for (const accion of acciones) {
      const { servicioId, ...datos } = accion.payload;
      try {
        const detalle = await withTx(async (client) => {
          switch (accion.tipo) {
            case 'cambio_estado': return cambiarEstado(client, req.tecnicoId, servicioId, datos);
            case 'registro':      return guardarRegistro(client, req.tecnicoId, servicioId, datos);
            case 'evidencia':     return guardarEvidencia(client, req.tecnicoId, servicioId, datos);
          }
        });
        resultados.push({ id: accion.id, ok: true, detalle });
      } catch (err) {
        // Errores 4xx (p. ej. servicio ajeno) no se arreglan reintentando
        const permanente = err instanceof HttpError && err.status < 500;
        resultados.push({
          id: accion.id,
          ok: false,
          reintentable: !permanente,
          error: err instanceof HttpError ? err.message : 'Error interno',
        });
        if (!(err instanceof HttpError)) console.error('Error en sync:', err);
      }
    }

    res.json({ resultados });
  } catch (err) {
    next(err);
  }
});

export default router;
