import { pool } from '../db.js';
import { HttpError } from './errors.js';
import { buscarUsuarioPorEmail } from './espo.js';

/** Devuelve el técnico de la app (incluye el mapeo a usuario de EspoCRM). */
export async function obtenerTecnico(tecnicoId) {
  const { rows } = await pool.query(
    'SELECT id, nombre, email, espo_user_id FROM tecnicos WHERE id = $1',
    [tecnicoId]
  );
  if (!rows[0]) throw new HttpError(401, 'Técnico no encontrado');
  return rows[0];
}

/**
 * Crea o actualiza el técnico local a partir del usuario autenticado en
 * EspoCRM (OAuth). La identidad la manda Espo: nunca el frontend.
 *
 * Reglas:
 *  - Si ya existe una fila con ese `espo_user_id`, se actualiza.
 *  - Si no, se reutiliza la fila con el mismo email (migración de cuentas
 *    locales) y se le enlaza el `espo_user_id`.
 *  - Si el email ya pertenece a otra fila, no se pisa para no violar el
 *    índice único: se conserva el email anterior y se registra el caso.
 */
export async function upsertTecnicoDesdeEspo({ espoUserId, nombre, email }) {
  const idEspo = String(espoUserId || '').trim();
  const correo = String(email || '').trim().toLowerCase();
  if (!idEspo) throw new HttpError(401, 'EspoCRM no devolvió el usuario autenticado');
  if (!correo) {
    throw new HttpError(403, 'Tu usuario de EspoCRM no tiene correo electrónico configurado.');
  }
  const nombreFinal = String(nombre || correo).trim() || correo;

  const buscar = () =>
    pool.query(
      `SELECT id, email FROM tecnicos
        WHERE espo_user_id = $1 OR email = $2
        ORDER BY (espo_user_id = $1) DESC, id ASC
        LIMIT 1`,
      [idEspo, correo]
    );

  const actualizar = async (id) => {
    const { rowCount } = await pool.query(
      'SELECT 1 FROM tecnicos WHERE email = $1 AND id <> $2',
      [correo, id]
    );
    const puedeEmail = rowCount === 0;
    await pool.query(
      `UPDATE tecnicos
          SET espo_user_id = $1,
              nombre = $2,
              email = CASE WHEN $3 THEN $4 ELSE email END
        WHERE id = $5`,
      [idEspo, nombreFinal, puedeEmail, correo, id]
    );
    if (!puedeEmail) {
      console.warn(
        `El email ${correo} ya pertenece a otro técnico local; se conserva el anterior.`
      );
    }
    return { id };
  };

  const { rows } = await buscar();
  if (rows[0]) return actualizar(rows[0].id);

  try {
    const ins = await pool.query(
      `INSERT INTO tecnicos (nombre, email, espo_user_id)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [nombreFinal, correo, idEspo]
    );
    return { id: ins.rows[0].id };
  } catch (err) {
    // Carrera con otro login simultáneo: reintenta sobre la fila ganadora.
    if (err?.code === '23505' || err?.code === '23503') {
      const otra = await buscar();
      if (otra.rows[0]) return actualizar(otra.rows[0].id);
    }
    throw err;
  }
}

/**
 * Resuelve y guarda el id del usuario de EspoCRM correspondiente al técnico.
 * El mapeo se hace por email la primera vez y queda persistido en `tecnicos`.
 * En modo OAuth el id ya viene fijado al iniciar sesión.
 */
export async function resolverEspoUserId(tecnicoId) {
  const tecnico = await obtenerTecnico(tecnicoId);
  if (tecnico.espo_user_id) return tecnico.espo_user_id;

  const usuario = await buscarUsuarioPorEmail(tecnico.email);
  if (!usuario) {
    throw new HttpError(
      403,
      'Tu usuario no existe en EspoCRM. Pide al administrador que cree el usuario con tu mismo correo.'
    );
  }

  await pool.query('UPDATE tecnicos SET espo_user_id = $1 WHERE id = $2', [usuario.id, tecnicoId]);
  return usuario.id;
}
