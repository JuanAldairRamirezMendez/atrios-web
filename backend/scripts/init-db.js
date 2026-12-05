// Crea la base de datos (si no existe), carga sql/schema.sql en instalaciones
// nuevas y aplica sql/migrations.sql SIEMPRE (migraciones idempotentes).
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemaPath = path.join(__dirname, '..', 'sql', 'schema.sql');
const migrationsPath = path.join(__dirname, '..', 'sql', 'migrations.sql');

if (!process.env.DATABASE_URL) {
  console.error('Falta DATABASE_URL. Crea el archivo .env (copia .env.example) y complétalo.');
  process.exit(1);
}
if (!fs.existsSync(schemaPath)) {
  console.error(`No se encontró ${schemaPath}`);
  process.exit(1);
}

const target = new URL(process.env.DATABASE_URL);
const dbName = decodeURIComponent(target.pathname.slice(1));
if (!/^[A-Za-z0-9_]+$/.test(dbName)) {
  console.error('El nombre de la base solo puede tener letras, números y guion bajo.');
  process.exit(1);
}

const adminUrl = new URL(process.env.DATABASE_URL);
adminUrl.pathname = '/postgres';

function explicar(err) {
  if (err.code === '28P01') return 'Contraseña incorrecta. Revisa DATABASE_URL en el .env.';
  if (err.code === 'ECONNREFUSED') return 'PostgreSQL no está corriendo. Inícialo desde "Servicios" de Windows.';
  if (err.code === '3D000') return 'La base de datos no existe.';
  return err.message;
}

async function main() {
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  const existe = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
  if (existe.rowCount === 0) {
    await admin.query(`CREATE DATABASE "${dbName}"`);
    console.log(`Base de datos "${dbName}" creada.`);
  } else {
    console.log(`La base de datos "${dbName}" ya existía.`);
  }
  await admin.end();

  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();

  const tablas = await db.query("SELECT to_regclass('public.tecnicos') AS t");
  if (!tablas.rows[0].t) {
    await db.query(fs.readFileSync(schemaPath, 'utf8'));
    console.log('Tablas creadas correctamente.');
  }

  if (fs.existsSync(migrationsPath)) {
    await db.query(fs.readFileSync(migrationsPath, 'utf8'));
    console.log('Migraciones aplicadas.');
  }

  const lista = await db.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name"
  );
  console.log('Tablas en la base:', lista.rows.map((r) => r.table_name).join(', '));
  await db.end();
}

main().catch((err) => {
  console.error('Error:', explicar(err));
  process.exit(1);
});
