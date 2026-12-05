import 'dotenv/config';
import pg from 'pg';

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  // Descomenta si tu proveedor (Supabase, Neon, Render) exige SSL:
  // ssl: { rejectUnauthorized: false },
});

/** Ejecuta fn(client) dentro de una transacción: COMMIT si todo sale bien, ROLLBACK si falla. */
export async function withTx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
