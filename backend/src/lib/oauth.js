import { HttpError } from './errors.js';

/**
 * Cliente OAuth 2.0 de EspoCRM (v10.1+).
 *
 * Endpoints (siempre sobre la URL del sitio, sin `/api/v1`):
 *   GET  /oauth/authorize
 *   POST /oauth/token
 *   POST /oauth/token/revoke
 *
 * El `client_secret` se envía en el cuerpo (client_secret_post), que es el
 * mecanismo estándar soportado por el servidor OAuth de Espo. Nunca se
 * expone al navegador.
 */

const timeout = () => Number(process.env.ESPO_TIMEOUT_MS || 15000);

const baseApi = () => (process.env.ESPO_BASE_URL || '').replace(/\/+$/, '');
const clientId = () => process.env.ESPO_OAUTH_CLIENT_ID || '';
const clientSecret = () => process.env.ESPO_OAUTH_CLIENT_SECRET || '';
const appBase = () => (process.env.APP_BASE_URL || '').replace(/\/+$/, '');

/** URL del sitio EspoCRM (raíz, sin `/api/v1`). */
export function sitioEspo() {
  const explicito = (process.env.ESPO_SITE_URL || '').trim();
  if (explicito) return explicito.replace(/\/+$/, '');
  return baseApi().replace(/\/api\/v1$/, '').replace(/\/+$/, '');
}

/** Redirect URI registrado en el cliente OAuth. */
export function redirectUri() {
  const explicito = (process.env.ESPO_OAUTH_REDIRECT_URI || '').trim();
  if (explicito) return explicito;
  const b = appBase();
  return b ? `${b}/api/auth/oauth/callback` : '';
}

export function scopes() {
  return (process.env.ESPO_OAUTH_SCOPES || '')
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .join(' ');
}

export const oauthConfigurado = () =>
  Boolean(baseApi() && sitioEspo() && clientId() && clientSecret() && redirectUri());

/** Lista de variables que faltan para operar con OAuth. */
export function problemasConfigOauth() {
  const faltan = [];
  if (!baseApi()) faltan.push('ESPO_BASE_URL');
  if (!sitioEspo()) faltan.push('ESPO_SITE_URL (o ESPO_BASE_URL)');
  if (!clientId()) faltan.push('ESPO_OAUTH_CLIENT_ID');
  if (!clientSecret()) faltan.push('ESPO_OAUTH_CLIENT_SECRET');
  if (!redirectUri()) faltan.push('ESPO_OAUTH_REDIRECT_URI (o APP_BASE_URL)');
  return faltan;
}

/** Construye la URL de autorización con `state` (sin PKCE: Espo no lo documenta). */
export function urlAutorizacion(state) {
  if (!oauthConfigurado()) {
    throw new HttpError(503, 'OAuth con EspoCRM no está configurado');
  }
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId(),
    redirect_uri: redirectUri(),
    state: String(state),
  });
  const alcance = scopes();
  if (alcance) params.set('scope', alcance);
  return `${sitioEspo()}/oauth/authorize?${params.toString()}`;
}

async function leerJson(res) {
  const texto = await res.text();
  if (!texto) return null;
  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

function normalizarToken(datos) {
  return {
    accessToken: datos.access_token,
    refreshToken: datos.refresh_token ?? null,
    tokenType: datos.token_type || 'Bearer',
    scope: datos.scope ?? null,
    expiresIn: Number(datos.expires_in) > 0 ? Number(datos.expires_in) : 3600,
  };
}

async function pedirToken(parametros) {
  if (!oauthConfigurado()) {
    throw new HttpError(503, 'OAuth con EspoCRM no está configurado');
  }

  const cuerpo = new URLSearchParams({
    ...parametros,
    client_id: clientId(),
    client_secret: clientSecret(),
  });

  let res;
  try {
    res = await fetch(`${sitioEspo()}/oauth/token`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: cuerpo,
      signal: AbortSignal.timeout(timeout()),
    });
  } catch (err) {
    const motivo = err?.name === 'TimeoutError' ? 'tiempo de espera agotado' : err.message;
    throw new HttpError(502, `No se pudo conectar con EspoCRM (${motivo})`);
  }

  const datos = await leerJson(res);
  if (!res.ok || !datos?.access_token) {
    const motivo = datos?.error_description || datos?.error || `HTTP ${res.status}`;
    // `invalid_grant` significa que el code/refresh token ya no sirve.
    // Los errores de configuración o de red no deben destruir la sesión.
    const status = datos?.error === 'invalid_grant' ? 401 : 502;
    throw new HttpError(status, `OAuth con EspoCRM: ${motivo}`);
  }
  return normalizarToken(datos);
}

/** Canjea el authorization code por tokens. */
export function intercambiarCodigo(code, redirect = redirectUri()) {
  return pedirToken({
    grant_type: 'authorization_code',
    code: String(code),
    redirect_uri: redirect,
  });
}

/** Renueva el access token usando el refresh token. */
export function refrescarToken(refreshToken) {
  if (!refreshToken) throw new HttpError(401, 'Sesión expirada');
  return pedirToken({
    grant_type: 'refresh_token',
    refresh_token: String(refreshToken),
  });
}

/**
 * Revoca un token en EspoCRM. Es best-effort: si falla, la sesión local
 * igualmente se destruye.
 */
export async function revocarToken(token, tipo = 'refresh_token') {
  if (!token || !oauthConfigurado()) return false;
  try {
    const cuerpo = new URLSearchParams({
      token: String(token),
      token_type_hint: tipo,
      client_id: clientId(),
      client_secret: clientSecret(),
    });
    const res = await fetch(`${sitioEspo()}/oauth/token/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: cuerpo,
      signal: AbortSignal.timeout(timeout()),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Identidad y ACL del usuario dueño del access token.
 * Es la fuente de verdad para crear/actualizar el técnico local.
 */
export async function obtenerUsuarioActual(accessToken) {
  if (!baseApi()) throw new HttpError(503, 'ESPO_BASE_URL no está configurada');

  let res;
  try {
    res = await fetch(`${baseApi()}/App/user`, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(timeout()),
    });
  } catch (err) {
    const motivo = err?.name === 'TimeoutError' ? 'tiempo de espera agotado' : err.message;
    throw new HttpError(502, `No se pudo conectar con EspoCRM (${motivo})`);
  }

  const datos = await leerJson(res);
  if (!res.ok) {
    const motivo = datos?.message || datos?.error || `HTTP ${res.status}`;
    throw new HttpError(res.status === 401 ? 401 : 502, `EspoCRM: ${motivo}`);
  }
  return datos;
}
