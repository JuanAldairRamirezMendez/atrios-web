import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { ZodError } from 'zod';
import { pool } from './db.js';
import { HttpError } from './lib/errors.js';
import { espoHabilitado } from './lib/espo.js';
import { modoOauth, problemasConfigSesion } from './lib/sessions.js';
import { problemasConfigOauth } from './lib/oauth.js';
import { auth } from './middleware/auth.js';
import { verificarOrigen } from './middleware/origen.js';
import authRoutes from './routes/auth.js';
import oauthRoutes from './routes/oauth.js';
import serviciosRoutes from './routes/servicios.js';
import syncRoutes from './routes/sync.js';
import clientesRoutes from './routes/clientes.js';
import adjuntosRoutes from './routes/adjuntos.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Falla rápido si se activa OAuth sin la configuración necesaria.
if (modoOauth()) {
  const faltan = [...problemasConfigSesion(), ...problemasConfigOauth()];
  if (faltan.length > 0) {
    console.error(`AUTH_MODE=oauth requiere: ${faltan.join(', ')}`);
    process.exit(1);
  }
}

const app = express();

// Railway y otros proxies: respeta X-Forwarded-For para el rate limit del login.
app.set('trust proxy', 1);

// CORS solo si hay orígenes explícitos. En producción el frontend y la API
// comparten dominio, así que no hace falta. Nunca se refleja cualquier origen
// junto con credenciales.
const origenesCors = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
if (origenesCors.length > 0) {
  app.use(cors({ origin: origenesCors, credentials: true }));
}
app.use(verificarOrigen);
// Las evidencias viajan en base64 (imágenes ya comprimidas en el navegador).
app.use(express.json({ limit: '15mb' }));

app.get('/api/health', async (_req, res) => {
  const estado = {
    authMode: modoOauth() ? 'oauth' : 'local',
    espoMode: espoHabilitado() ? 'espocrm' : 'local',
  };
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, db: 'conectada', ...estado });
  } catch {
    res.status(500).json({ ok: false, db: 'sin conexión', ...estado });
  }
});

app.use('/api/auth', authRoutes);                    // login local (solo modo local)
app.use('/api/auth', oauthRoutes);                   // OAuth, sesión y perfil
app.use('/api/adjuntos', adjuntosRoutes);            // público, URL firmada
app.use('/api/servicios', auth, serviciosRoutes);    // protegido
app.use('/api/sync', auth, syncRoutes);              // protegido
app.use('/api/clientes', auth, clientesRoutes);      // protegido

// Servir frontend build en producción (monolito)
if (process.env.NODE_ENV === 'production') {
  const frontendPath = path.join(__dirname, '../../frontend/dist');
  app.use(express.static(frontendPath));

  // Catch-all: devuelve index.html para rutas del frontend (React Router)
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(frontendPath, 'index.html'));
  });
} else {
  // En desarrollo: 404 para rutas no API
  app.use((req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));
}

// Manejador central de errores
app.use((err, _req, res, _next) => {
  if (err instanceof ZodError) {
    return res.status(400).json({ error: 'Datos inválidos', detalles: err.issues });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor' });
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`API escuchando en http://localhost:${port}`));
