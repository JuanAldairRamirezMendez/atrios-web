import { Router } from 'express';
import { HttpError } from '../lib/errors.js';
import { syncSchema } from '../lib/schemas.js';
import { cambiarEstado, guardarRegistro } from '../lib/ordenes.js';

const router = Router();

/**
 * POST /api/sync
 * Body: { acciones: [{ id, tipo, payload }, ...] }
 * Procesa en orden y responde qué acciones salieron bien para que el
 * frontend borre solo esas de su cola.
 *
 * Las evidencias NO pasan por aquí: se envían a
 * POST /api/servicios/:id/evidencias para no cargar fotos en este cuerpo.
 */
router.post('/', async (req, res, next) => {
  try {
    const { acciones } = syncSchema.parse(req.body);
    const resultados = [];

    for (const accion of acciones) {
      const { servicioId, ...datos } = accion.payload;
      try {
        const detalle =
          accion.tipo === 'cambio_estado'
            ? await cambiarEstado(req.tecnicoId, servicioId, datos)
            : await guardarRegistro(req.tecnicoId, servicioId, datos);
        resultados.push({ id: accion.id, ok: true, detalle });
      } catch (err) {
        // Errores 4xx (p. ej. orden ajena o transición inválida) no se arreglan reintentando.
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
