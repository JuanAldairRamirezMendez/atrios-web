/**
 * Utilidades de cookies sin dependencias externas.
 *
 * La sesión viaja en una cookie HttpOnly: el JavaScript del navegador no
 * puede leerla, y en producción se marca Secure + SameSite=Lax.
 */

export function parseCookies(header = '') {
  const salida = {};
  for (const parte of String(header).split(';')) {
    const i = parte.indexOf('=');
    if (i < 0) continue;
    const nombre = parte.slice(0, i).trim();
    if (!nombre) continue;
    let valor = parte.slice(i + 1).trim();
    if (valor.startsWith('"') && valor.endsWith('"')) valor = valor.slice(1, -1);
    try {
      salida[nombre] = decodeURIComponent(valor);
    } catch {
      salida[nombre] = valor;
    }
  }
  return salida;
}

/**
 * Secure por defecto en producción. `COOKIE_SECURE=false` permite probar
 * OAuth por HTTP en local sin relajar el despliegue real.
 */
export function cookieSegura() {
  if (process.env.COOKIE_SECURE === 'true') return true;
  if (process.env.COOKIE_SECURE === 'false') return false;
  return process.env.NODE_ENV === 'production';
}

export function serializarCookie(
  nombre,
  valor,
  { maxAge, path = '/', httpOnly = true, sameSite = 'Lax' } = {}
) {
  const partes = [`${nombre}=${encodeURIComponent(valor)}`, `Path=${path}`];
  if (httpOnly) partes.push('HttpOnly');
  if (cookieSegura()) partes.push('Secure');
  if (sameSite) partes.push(`SameSite=${sameSite}`);
  if (typeof maxAge === 'number') {
    const segundos = Math.max(0, Math.floor(maxAge));
    partes.push(`Max-Age=${segundos}`);
    if (segundos === 0) partes.push('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
  }
  return partes.join('; ');
}

export function fijarCookie(res, nombre, valor, opciones) {
  res.append('Set-Cookie', serializarCookie(nombre, valor, opciones));
}

export function borrarCookie(res, nombre, { path = '/' } = {}) {
  fijarCookie(res, nombre, '', { path, maxAge: 0 });
}
