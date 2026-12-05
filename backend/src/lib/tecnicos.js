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
 * Resuelve y guarda el id del usuario de EspoCRM correspondiente al técnico.
 * El mapeo se hace por email la primera vez y queda persistido en `tecnicos`.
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
