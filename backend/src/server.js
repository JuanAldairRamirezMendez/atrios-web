import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { ZodError } from 'zod';
import { pool } from './db.js';
import { HttpError } from './lib/errors.js';
import { auth } from './middleware/auth.js';
import authRoutes from './routes/auth.js';
import serviciosRoutes from './routes/servicios.js';
import syncRoutes from './routes/sync.js';
import clientesRoutes from './routes/clientes.js';
import adjuntosRoutes from './routes/adjuntos.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// Railway y otros proxies: respeta X-Forwarded-For para el rate limit del login.
app.set('trust proxy', 1);

app.use(cors({ origin: process.env.CORS_ORIGIN?.split(',') ?? true }));
// Las evidencias viajan en base64 (imágenes ya comprimidas en el navegador).
app.use(express.json({ limit: '15mb' }));

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, db: 'conectada' });
  } catch {
    res.status(500).json({ ok: false, db: 'sin conexión' });
  }
});

app.use('/api/auth', authRoutes);                    // público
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
