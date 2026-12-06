import { pool } from '../db.js';
import { HttpError } from './errors.js';
import { cifrar, descifrar, hash, aleatorio } from './crypto.js';
import { parseCookies, fijarCookie, borrarCookie } from './cookies.js';
import { refrescarToken } from './oauth.js';

/**
 * Sesiones propias de ATRIOS.
 *
 * - El navegador recibe un id aleatorio en una cookie HttpOnly.
 * - En PostgreSQL solo se guarda el hash SHA-256 de ese id.
 * - Los tokens de EspoCRM se guardan cifrados (AES-256-GCM).
 * - El frontend nunca ve ni el id de sesión ni los tokens.
 */

export const COOKIE_SESION = 'atrios_session';

export const modoOauth = () =>
  (process.env.AUTH_MODE || 'local').toLowerCase() === 'oauth';

const ttlDias = () => {
  const n = Number(process.env.SESSION_TTL_DAYS || 30);
  return Number.isFinite(n) && n > 0 ? n : 30;
};

const ttlSegundos = () => ttlDias() * 86400;

/** Lista de variables que faltan para operar con sesiones cifradas. */
export function problemasConfigSesion() {
  const faltan = [];
  const clave = Buffer.from(process.env.SESSION_ENCRYPTION_KEY || '', 'base64');
  if (clave.length !== 32) {
    faltan.push('SESSION_ENCRYPTION_KEY (32 bytes en base64)');
  }
  return faltan;
}

export function sesionIdDesdeRequest(req) {
  return parseCookies(req?.headers?.cookie || '')[COOKIE_SESION] || null;
}

export function crearCookieSesion(res, id) {
  fijarCookie(res, COOKIE_SESION, id, {
    maxAge: ttlSegundos(),
    path: '/',
    sameSite: 'Lax',
  });
}

export function borrarCookieSesion(res) {
  borrarCookie(res, COOKIE_SESION, { path: '/' });
}

export async function crearSesion({ tecnicoId, espoUserId, tokens, req }) {
  const id = aleatorio(32);
  const idHash = hash(id);
  const ahora = Date.now();
  const expira = new Date(ahora + ttlSegundos() * 1000);
  const accessExpira = new Date(ahora + (tokens.expiresIn || 3600) * 1000);

  // Limpieza oportunista de sesiones vencidas.
  pool.query('DELETE FROM sesiones WHERE expires_at < now()').catch(() => {});

  await pool.query(
    `INSERT INTO sesiones
       (id, tecnico_id, espo_user_id, access_token_enc, refresh_token_enc,
        access_expires_at, refresh_expires_at, expires_at, user_agent, ip)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      idHash,
      tecnicoId,
      espoUserId,
      cifrar(tokens.accessToken),
      cifrar(tokens.refreshToken),
      accessExpira,
      expira,
      expira,
      String(req?.headers?.['user-agent'] || '').slice(0, 255),
      String(req?.ip || '').slice(0, 64),
    ]
  );

  return id;
}

/** Devuelve la sesión con tokens descifrados, o null si no es válida. */
export async function leerSesion(id) {
  if (!id) return null;
  const idHash = hash(id);

  const { rows } = await pool.query(
    `SELECT s.*, t.nombre, t.email
       FROM sesiones s
       JOIN tecnicos t ON t.id = s.tecnico_id
      WHERE s.id = $1`,
    [idHash]
  );
  const sesion = rows[0];
  if (!sesion) return null;

  if (new Date(sesion.expires_at).getTime() <= Date.now()) {
    await destruirSesion(id);
    return null;
  }

  let accessToken;
  let refreshToken;
  try {
    accessToken = descifrar(sesion.access_token_enc);
    refreshToken = descifrar(sesion.refresh_token_enc);
  } catch {
    // Clave rotada o dato corrupto: la sesión no se puede usar.
    await destruirSesion(id);
    return null;
  }

  // Actualiza last_seen como máximo cada 5 minutos para no escribir en cada request.
  pool
    .query(
      `UPDATE sesiones SET last_seen_at = now()
        WHERE id = $1 AND last_seen_at < now() - interval '5 minutes'`,
      [idHash]
    )
    .catch(() => {});

  return { ...sesion, accessToken, refreshToken };
}

export async function guardarTokens(idHash, tokens) {
  const accessExpira = new Date(Date.now() + (tokens.expiresIn || 3600) * 1000);
  await pool.query(
    `UPDATE sesiones
        SET access_token_enc = $2,
            refresh_token_enc = COALESCE($3, refresh_token_enc),
            access_expires_at = $4,
            refresh_expires_at = expires_at,
            last_seen_at = now()
      WHERE id = $1`,
    [idHash, cifrar(tokens.accessToken), cifrar(tokens.refreshToken), accessExpira]
  );
}

export async function destruirSesion(id) {
  if (!id) return;
  await pool.query('DELETE FROM sesiones WHERE id = $1', [hash(id)]);
}

const refrescos = new Map();

/**
 * Renueva los tokens de una sesión. Un lock en memoria evita que dos
 * peticiones simultáneas consuman el mismo refresh token.
 *
 * Nota: con varias réplicas haría falta un lock en PostgreSQL.
 */
export function renovarSesion(sesion) {
  if (refrescos.has(sesion.id)) return refrescos.get(sesion.id);

  const promesa = (async () => {
    if (!sesion.refreshToken) throw new HttpError(401, 'Sesión expirada');
    const tokens = await refrescarToken(sesion.refreshToken);
    await guardarTokens(sesion.id, tokens);
    return {
      ...sesion,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken ?? sesion.refreshToken,
      access_expires_at: new Date(Date.now() + (tokens.expiresIn || 3600) * 1000),
    };
  })().finally(() => refrescos.delete(sesion.id));

  refrescos.set(sesion.id, promesa);
  return promesa;
}
