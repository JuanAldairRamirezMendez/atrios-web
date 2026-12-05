import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { getStorage, ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';

let fb = null;

// Se inicializa solo cuando hace falta, así la app abre aunque Firebase no esté configurado todavía
function obtenerFirebase() {
  if (fb) return fb;
  const env = import.meta.env;
  if (!env.VITE_FIREBASE_API_KEY || !env.VITE_FIREBASE_STORAGE_BUCKET) {
    throw new Error('Firebase no está configurado (revisa el archivo .env del frontend)');
  }
  const app = initializeApp({
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    appId: env.VITE_FIREBASE_APP_ID,
  });
  const storage = getStorage(app);
  storage.maxUploadRetryTime = 30000; // si la red es mala, falla en 30 s en vez de quedarse colgado
  fb = { auth: getAuth(app), storage };
  return fb;
}

/** Sube un Blob a Storage y devuelve la URL de descarga. */
export async function subirFoto(blob, path, onProgress) {
  const { auth, storage } = obtenerFirebase();
  if (!auth.currentUser) await signInAnonymously(auth);

  const r = ref(storage, path);
  const task = uploadBytesResumable(r, blob, { contentType: blob.type || 'image/jpeg' });

  await new Promise((resolve, reject) => {
    task.on(
      'state_changed',
      (s) => onProgress?.(Math.round((s.bytesTransferred / s.totalBytes) * 100)),
      reject,
      resolve
    );
  });

  return { url: await getDownloadURL(r) };
}
