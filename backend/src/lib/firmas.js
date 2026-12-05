import crypto from 'node:crypto';

const secreto = () => process.env.JWT_SECRET || 'dev-secret-cambiar';

/**
 * Firma una URL temporal para servir un adjunto de EspoCRM a través del backend
 * (las imágenes no pueden enviar el header Authorization).
 */
export function firmar(id, segundos = 3600) {
  const exp = Math.floor(Date.now() / 1000) + segundos;
  const sig = crypto.createHmac('sha256', secreto()).update(`${id}.${exp}`).digest('base64url');
  return { exp, sig };
}

export function verificar(id, exp, sig) {
  if (!exp || !sig) return false;
  if (Number(exp) < Math.floor(Date.now() / 1000)) return false;
  const esperado = crypto.createHmac('sha256', secreto()).update(`${id}.${exp}`).digest('base64url');
  const a = Buffer.from(String(sig));
  const b = Buffer.from(esperado);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
