import { Router } from 'express';
import { verificar } from '../lib/firmas.js';
import { obtenerAdjunto, descargarAdjunto } from '../lib/espo.js';
import { HttpError } from '../lib/errors.js';

const router = Router();

/**
 * GET /api/adjuntos/:id?exp=...&sig=...
 *
 * Proxy de adjuntos de EspoCRM. Las etiquetas <img> no pueden enviar el
 * header de autorización, por eso el backend firma una URL temporal (HMAC)
 * al listar las evidencias. La API key de EspoCRM nunca sale del servidor.
 */
router.get('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!verificar(id, req.query.exp, req.query.sig)) {
      throw new HttpError(403, 'Enlace inválido o expirado');
    }

    const adjunto = await obtenerAdjunto(id);
    const { buffer, contentType } = await descargarAdjunto(adjunto);

    res.set('Content-Type', contentType);
    res.set('Cache-Control', 'private, max-age=300');
    res.send(buffer);
  } catch (err) {
    next(err);
  }
});

export default router;
