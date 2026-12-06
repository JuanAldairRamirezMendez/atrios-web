import { Router } from 'express';
import { pool } from '../db.js';
import { auth } from '../middleware/auth.js';
import { aleatorio, igualSeguro } from '../lib/crypto.js';
import { parseCookies, fijarCookie, borrarCookie } from '../lib/cookies.js';
import {
  modoOauth,
  sesionIdDesdeRequest,
  crearSesion,
  leerSesion,
  destruirSesion,
  crearCookieSesion,
  borrarCookieSesion,
} from '../lib/sessions.js';
import {
  oauthConfigurado,
  urlAutorizacion,
  intercambiarCodigo,
  obtenerUsuarioActual,
  revocarToken,
} from '../lib/oauth.js';
import { upsertTecnicoDesdeEspo } from '../lib/tecnicos.js';

const router = Router();

const COOKIE_STATE = 'atrios_oauth_state';
const PATH_STATE = '/api/auth/oauth';

// Límite simple en memoria por IP para start/callback.
const intentos = new Map();
function limitarOauth(req, res, next) {
  const ip = req.ip || req.socket?.remoteAddress || 'desconocida';
  const ahora = Date.now();
  const reg = intentos.get(ip);

  if (!reg || ahora > reg.reset) {
    intentos.set(ip, { count: 1, reset: ahora + 60000 });
    return next();
  }
  reg.count += 1;
  if (reg.count > 20) {
    return res.status(429).json({ error: 'Demasiados intentos. Espera un minuto.' });
  }
  next();
}

/** GET /api/auth/config -> modo de autenticación para el frontend. */
router.get('/config', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({
    mode: modoOauth() ? 'oauth' : 'local',
    oauthDisponible: oauthConfigurado(),
  });
});

/** GET /api/auth/oauth/start -> redirige al login de EspoCRM. */
router.get('/oauth/start', limitarOauth, (req, res) => {
  if (!modoOauth()) return res.status(404).json({ error: 'OAuth no habilitado' });
  if (!oauthConfigurado()) return res.redirect('/login?error=oauth_no_config');

  const state = aleatorio(32);
  fijarCookie(res, COOKIE_STATE, state, {
    maxAge: 600,
    path: PATH_STATE,
    sameSite: 'Lax',
  });

  let destino;
  try {
    destino = urlAutorizacion(state);
  } catch {
    return res.redirect('/login?error=oauth_no_config');
  }
  res.redirect(302, destino);
});

/** GET /api/auth/oauth/callback -> canjea el code y crea la sesión local. */
router.get('/oauth/callback', limitarOauth, async (req, res) => {
  if (!modoOauth()) return res.status(404).json({ error: 'OAuth no habilitado' });

  const { code, state, error } = req.query;
  const cookies = parseCookies(req.headers.cookie || '');
  const esperado = cookies[COOKIE_STATE] || '';
  borrarCookie(res, COOKIE_STATE, { path: PATH_STATE });

  if (error) return res.redirect('/login?error=oauth_denegado');
  if (!code || !state || !esperado || !igualSeguro(String(state), esperado)) {
    return res.redirect('/login?error=oauth_state');
  }

  try {
    const tokens = await intercambiarCodigo(String(code));
    const datos = await obtenerUsuarioActual(tokens.accessToken);
    const usuario = datos?.user ?? datos;

    if (!usuario?.id) throw new Error('App/user no devolvió el usuario');

    const tecnico = await upsertTecnicoDesdeEspo({
      espoUserId: usuario.id,
      nombre: usuario.name,
      email: usuario.emailAddress,
    });

    const id = await crearSesion({
      tecnicoId: tecnico.id,
      espoUserId: usuario.id,
      tokens,
      req,
    });

    crearCookieSesion(res, id);
    // `login=1` indica al frontend que descarte cualquier logout pendiente.
    return res.redirect('/agenda?login=1');
  } catch (err) {
    // Nunca se registran tokens ni secretos.
    console.error('OAuth callback:', err?.message || err);
    return res.redirect('/login?error=oauth_fallo');
  }
});

/** GET /api/auth/me -> perfil de la sesión actual (sin tokens). */
router.get('/me', auth, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, nombre, email, espo_user_id FROM tecnicos WHERE id = $1',
      [req.tecnicoId]
    );
    if (!rows[0]) return res.status(401).json({ error: 'Usuario no encontrado' });

    res.set('Cache-Control', 'no-store');
    res.json({
      tecnico: {
        id: rows[0].id,
        nombre: rows[0].nombre,
        email: rows[0].email,
        espoUserId: rows[0].espo_user_id ?? null,
      },
      modo: modoOauth() ? 'oauth' : 'local',
    });
  } catch (err) {
    next(err);
  }
});

/** POST /api/auth/logout -> revoca en Espo (best-effort) y destruye la sesión. */
router.post('/logout', async (req, res, next) => {
  try {
    const id = sesionIdDesdeRequest(req);
    if (id) {
      const sesion = await leerSesion(id).catch(() => null);
      if (sesion) {
        await Promise.allSettled([
          sesion.accessToken ? revocarToken(sesion.accessToken, 'access_token') : null,
          sesion.refreshToken ? revocarToken(sesion.refreshToken, 'refresh_token') : null,
        ].filter(Boolean));
      }
      await destruirSesion(id).catch(() => {});
    }
    borrarCookieSesion(res);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

export default router;
