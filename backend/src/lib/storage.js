import { createClient } from '@supabase/supabase-js';
import { HttpError } from './errors.js';

export const nombreBucket = () => process.env.SUPABASE_BUCKET || 'fotos';

let cliente = null;
function supabase() {
  if (cliente) return cliente;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new HttpError(503, 'El almacenamiento de fotos no está configurado en el servidor (revisa SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY)');
  }
  cliente = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return cliente;
}

/** Referencia estable al objeto (el bucket es privado: para verlo se usa una URL firmada). */
export const referenciaObjeto = (path) =>
  `${process.env.SUPABASE_URL ?? 'supabase'}/storage/v1/object/${nombreBucket()}/${path}`;

/**
 * Sube un archivo al bucket privado usando la service_role.
 * Se usa cuando EspoCRM no está configurado (modo demo/local).
 */
export async function subirObjeto(path, buffer, contentType = 'image/jpeg') {
  const { error } = await supabase()
    .storage.from(nombreBucket())
    .upload(path, buffer, { contentType, upsert: true });
  if (error) throw new HttpError(502, `No se pudo guardar la foto: ${error.message}`);
  return { path };
}

/** Devuelve un Map ruta -> URL temporal de lectura. */
export async function firmarLecturas(paths, segundos = 3600) {
  if (paths.length === 0) return new Map();
  const { data, error } = await supabase().storage.from(nombreBucket()).createSignedUrls(paths, segundos);
  if (error) throw new HttpError(502, `No se pudieron firmar las URLs: ${error.message}`);
  return new Map(data.map((d) => [d.path, d.signedUrl ?? null]));
}

/** Agrega `url` (firmada) a cada fila con storage_path. Si Supabase falla, url queda en null sin romper la respuesta. */
export async function conUrlsFirmadas(rows) {
  const conPath = rows.filter((r) => r.storage_path);
  if (conPath.length === 0) return rows;
  try {
    const mapa = await firmarLecturas(conPath.map((r) => r.storage_path));
    return rows.map((r) =>
      r.storage_path ? { ...r, url: mapa.get(r.storage_path) ?? r.url ?? null } : r
    );
  } catch (err) {
    console.error('No se pudieron firmar las URLs de las fotos:', err.message);
    return rows.map((r) => (r.storage_path ? { ...r, url: null } : r));
  }
}
