import crypto from 'node:crypto';

/**
 * Cifrado simétrico para tokens OAuth en reposo.
 *
 * Los access/refresh tokens NUNCA se guardan en claro en PostgreSQL.
 * Se usa AES-256-GCM con una clave de 32 bytes en base64:
 *
 *   openssl rand -base64 32
 *
 * Formato guardado: v1.<iv>.<tag>.<ciphertext> (base64url).
 */

const VERSION = 'v1';

function clave() {
  const crudo = process.env.SESSION_ENCRYPTION_KEY || '';
  const bytes = Buffer.from(crudo, 'base64');
  if (bytes.length !== 32) {
    throw new Error(
      'SESSION_ENCRYPTION_KEY inválida: se esperan 32 bytes codificados en base64.'
    );
  }
  return bytes;
}

export function cifrar(texto) {
  if (texto === null || texto === undefined) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', clave(), iv);
  const cifrado = Buffer.concat([cipher.update(String(texto), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    VERSION,
    iv.toString('base64url'),
    tag.toString('base64url'),
    cifrado.toString('base64url'),
  ].join('.');
}

export function descifrar(valor) {
  if (valor === null || valor === undefined || valor === '') return null;
  const partes = String(valor).split('.');
  if (partes.length !== 4 || partes[0] !== VERSION) {
    throw new Error('Formato de token cifrado inválido');
  }
  const [, iv, tag, cifrado] = partes;
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    clave(),
    Buffer.from(iv, 'base64url')
  );
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(cifrado, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

/** Hash determinista para guardar el id de sesión (nunca el valor en claro). */
export function hash(valor) {
  return crypto.createHash('sha256').update(String(valor)).digest('hex');
}

/** Cadena aleatoria segura para ids de sesión y `state` OAuth. */
export function aleatorio(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

/** Comparación en tiempo constante para `state` de OAuth. */
export function igualSeguro(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}
