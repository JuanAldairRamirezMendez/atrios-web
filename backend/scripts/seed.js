import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { pool } from '../src/db.js';
import { espoHabilitado } from '../src/lib/espo.js';

/**
 * Datos de demostración (modo local, cuando EspoCRM no está configurado).
 * Es idempotente: puede ejecutarse en cada arranque sin duplicar filas.
 */
const hash = await bcrypt.hash('tecnico123', 10);

const { rows: [tec] } = await pool.query(
  `INSERT INTO tecnicos (nombre, email, password_hash)
   VALUES ('Carlos Ramírez', 'tecnico@demo.com', $1)
   ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
   RETURNING id`,
  [hash]
);

// Con EspoCRM configurado, clientes y órdenes viven en el CRM: no se duplican aquí.
if (espoHabilitado()) {
  console.log('EspoCRM configurado: se omite el seed de clientes/servicios (fuente de verdad = CRM).');
  console.log('Login local: tecnico@demo.com / tecnico123');
  await pool.end();
  process.exit(0);
}

const clientes = [
  ['María Torres', '987111222'],
  ['Inversiones Andina SAC', '987333444'],
  ['José Paredes', '987555666'],
];

const ids = [];
for (const [nombre, tel] of clientes) {
  const ins = await pool.query(
    `INSERT INTO clientes (nombre, telefono)
     SELECT $1::varchar(150), $2::varchar(30)
      WHERE NOT EXISTS (SELECT 1 FROM clientes WHERE nombre = $1::varchar(150))
     RETURNING id`,
    [nombre, tel]
  );
  if (ins.rows[0]) {
    ids.push(ins.rows[0].id);
  } else {
    const { rows } = await pool.query(
      'SELECT id FROM clientes WHERE nombre = $1 ORDER BY id LIMIT 1',
      [nombre]
    );
    ids.push(rows[0].id);
  }
}

// 4 servicios para HOY (hora de Lima), solo si aún no existen.
const servicios = [
  [ids[0], 'Instalación de punto de red', 'Av. Arequipa 1234, Lince',          -12.0850, -77.0330, '09:00'],
  [ids[1], 'Mantenimiento de servidor',   'Av. Javier Prado 2500, San Isidro', -12.0910, -77.0260, '11:00'],
  [ids[2], 'Revisión de cableado',        'Jr. de la Unión 500, Cercado',      -12.0464, -77.0305, '14:30'],
  [ids[0], 'Configuración de router',     'Av. Arequipa 1234, Lince',          -12.0850, -77.0330, '16:00'],
];

for (const [cli, desc, dir, lat, lng, hora] of servicios) {
  await pool.query(
    `INSERT INTO servicios
       (cliente_id, tecnico_id, descripcion, direccion, latitud, longitud, fecha_programada, estado)
     SELECT $1::bigint, $2::bigint, $3::text, $4::varchar(255),
            $5::numeric(9,6), $6::numeric(9,6),
            (((now() AT TIME ZONE 'America/Lima')::date)::timestamp + $7::time) AT TIME ZONE 'America/Lima',
            'Pending'
      WHERE NOT EXISTS (
        SELECT 1 FROM servicios s
         WHERE s.cliente_id = $1::bigint
           AND s.descripcion = $3::text
           AND (s.fecha_programada AT TIME ZONE 'America/Lima')::date
               = (now() AT TIME ZONE 'America/Lima')::date
      )`,
    [cli, tec.id, desc, dir, lat, lng, hora]
  );
}

console.log('Datos de prueba listos. Login: tecnico@demo.com / tecnico123');
await pool.end();
