import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { pool } from '../db.js';

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = loginSchema.parse(req.body);

    const { rows } = await pool.query(
      'SELECT id, nombre, email, password_hash FROM tecnicos WHERE email = $1',
      [email.toLowerCase()]
    );
    const tecnico = rows[0];

    // Si el email no existe, igual se hace un compare para no filtrar por tiempo de respuesta
    const hash = tecnico?.password_hash ?? (await bcrypt.hash('dummy', 10));
    const ok = await bcrypt.compare(password, hash);
    if (!tecnico || !ok) {
      return res.status(401).json({ error: 'Credenciales incorrectas' });
    }

    const token = jwt.sign({ sub: String(tecnico.id) }, process.env.JWT_SECRET, {
      expiresIn: process.env.JWT_EXPIRES_IN || '12h',
    });

    res.json({ token, tecnico: { id: tecnico.id, nombre: tecnico.nombre, email: tecnico.email } });
  } catch (err) {
    next(err);
  }
});

export default router;
