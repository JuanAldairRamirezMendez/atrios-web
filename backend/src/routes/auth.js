import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { pool } from '../db.js';
import { espoHabilitado, buscarUsuarioPorEmail } from '../lib/espo.js';
import { modoOauth } from '../lib/sessions.js';

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

// Límite simple en memoria: 10 intentos por IP cada minuto.
// En un despliegue con varias instancias conviene moverlo a un almacén compartido.
const intentos = new Map();
function limitarLogin(req, res, next) {
  const ip = req.ip || req.socket?.remoteAddress || 'desconocida';
  const ahora = Date.now();
  const reg = intentos.get(ip);

  if (!reg || ahora > reg.reset) {
    intentos.set(ip, { count: 1, reset: ahora + 60000 });
    return next();
  }

  reg.count += 1;
  if (reg.count > 10) {
    return res.status(429).json({ error: 'Demasiados intentos. Espera un minuto e inténtalo de nuevo.' });
  }
  next();
}

router.post('/login', limitarLogin, async (req, res, next) => {
  // En producción la identidad la valida EspoCRM vía OAuth. El login local
  // queda solo para desarrollo/modo demo.
  if (modoOauth()) {
    return res.status(404).json({ error: 'Usa el inicio de sesión de EspoCRM' });
  }
  try {
    const { email, password } = loginSchema.parse(req.body);

    const { rows } = await pool.query(
      'SELECT id, nombre, email, password_hash, espo_user_id FROM tecnicos WHERE email = $1',
      [email.toLowerCase()]
    );
    const tecnico = rows[0];

    // Si el email no existe, igual se hace un compare para no filtrar por tiempo de respuesta
    const hash = tecnico?.password_hash ?? (await bcrypt.hash('dummy', 10));
    const ok = await bcrypt.compare(password, hash);
    if (!tecnico || !ok) {
      return res.status(401).json({ error: 'Credenciales incorrectas' });
    }

    // Mapeo app <-> EspoCRM (por email). Si falla, el login sigue funcionando
    // y el error se informa al consultar órdenes.
    let espoUserId = tecnico.espo_user_id ?? null;
    if (espoHabilitado() && !espoUserId) {
      try {
        const usuario = await buscarUsuarioPorEmail(tecnico.email);
        if (usuario) {
          espoUserId = usuario.id;
          await pool.query('UPDATE tecnicos SET espo_user_id = $1 WHERE id = $2', [
            usuario.id,
            tecnico.id,
          ]);
        }
      } catch (err) {
        console.warn('No se pudo mapear el usuario de EspoCRM:', err.message);
      }
    }

    const token = jwt.sign({ sub: String(tecnico.id) }, process.env.JWT_SECRET, {
      expiresIn: process.env.JWT_EXPIRES_IN || '12h',
    });

    res.json({
      token,
      tecnico: {
        id: tecnico.id,
        nombre: tecnico.nombre,
        email: tecnico.email,
        espoUserId,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
