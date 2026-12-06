import jwt from 'jsonwebtoken';
import { conContexto } from '../lib/contexto.js';
import { HttpError } from '../lib/errors.js';
import {
  modoOauth,
  sesionIdDesdeRequest,
  leerSesion,
  renovarSesion,
  destruirSesion,
} from '../lib/sessions.js';

/**
 * Autenticación de la API.
 *
 * - `AUTH_MODE=oauth` (producción): sesión propia por cookie HttpOnly.
 *   El access token de EspoCRM se renueva si está vencido y se propaga al
 *   cliente de EspoCRM mediante AsyncLocalStorage.
 * - `AUTH_MODE=local` (desarrollo/modo demo): JWT Bearer, como antes.
 */
export function auth(req, res, next) {
  if (modoOauth()) return authOauth(req, res, next).catch(next);
  return authLocal(req, res, next);
}

function authLocal(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Token requerido' });

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const id = Number(payload.sub);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(401).json({ error: 'Token inválido o expirado' });
    }
    req.tecnicoId = id;
    next();
  } catch {
    res.status(401).json({ error: 'Token inválido o expirado' });
  }
}

async function authOauth(req, res, next) {
  const id = sesionIdDesdeRequest(req);
  if (!id) return res.status(401).json({ error: 'Sesión requerida' });

  let sesion = await leerSesion(id);
  if (!sesion) {
    return res.status(401).json({ error: 'Sesión expirada' });
  }

  // Margen de 30 s para no enviar un token que vence durante la petición.
  const vence = new Date(sesion.access_expires_at || 0).getTime();
  if (!sesion.accessToken || vence - 30000 <= Date.now()) {
    try {
      sesion = await renovarSesion(sesion);
    } catch (err) {
      // Solo se destruye si Espo dijo que el refresh token ya no sirve.
      // Una caída de red/Espo no debe cerrar la sesión ni borrar la caché.
      if (err instanceof HttpError && err.status === 401) {
        await destruirSesion(id).catch(() => {});
        return res.status(401).json({ error: 'Sesión expirada' });
      }
      return next(err);
    }
  }

  req.tecnicoId = Number(sesion.tecnico_id);
  req.tecnico = { id: sesion.tecnico_id, nombre: sesion.nombre, email: sesion.email };
  req.espoUserId = sesion.espo_user_id;
  req.sesion = sesion;

  // Todo el resto de la petición (incluidas sus promesas) corre con el token
  // del usuario, de modo que EspoCRM aplique su ACL real.
  conContexto({ espoToken: sesion.accessToken }, () => next());
}
