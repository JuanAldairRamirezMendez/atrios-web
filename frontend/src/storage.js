import { createClient } from '@supabase/supabase-js';
import api from './api';

let cliente = null;

// Se inicializa solo cuando hace falta, así la app abre aunque Supabase no esté configurado todavía
function obtenerSupabase() {
  if (cliente) return cliente;
  const { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: key } = import.meta.env;
  if (!url || !key) {
    throw new Error('Supabase no está configurado (revisa VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en el .env del frontend)');
  }
  cliente = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return cliente;
}

/**
 * Sube un Blob a Supabase Storage.
 * 1) Le pide al backend un permiso temporal (solo para servicios del técnico y la ruta que le toca).
 * 2) Sube la foto directo a Supabase con ese permiso.
 * Devuelve { path }; la URL de lectura la firma el backend al consultar las evidencias.
 */
export async function subirFoto(blob, servicioId, clientUuid, onProgress) {
  const sb = obtenerSupabase();
  onProgress?.(0);

  const { data: firma } = await api.post(`/servicios/${servicioId}/evidencias/firma`, { client_uuid: clientUuid });

  const { error } = await sb.storage
    .from(firma.bucket)
    .uploadToSignedUrl(firma.path, firma.token, blob, { contentType: blob.type || 'image/jpeg' });
  if (error) throw new Error(error.message);

  onProgress?.(100);
  return { path: firma.path };
}
