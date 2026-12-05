import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { pool } from '../src/db.js';

const hash = await bcrypt.hash('tecnico123', 10);

const { rows: [tec] } = await pool.query(
  `INSERT INTO tecnicos (nombre, email, password_hash)
   VALUES ('Carlos Ramírez', 'tecnico@demo.com', $1)
   ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
   RETURNING id`,
  [hash]
);

const clientes = [
  ['María Torres', '987111222'],
  ['Inversiones Andina SAC', '987333444'],
  ['José Paredes', '987555666'],
];
const ids = [];
for (const [nombre, tel] of clientes) {
  const { rows } = await pool.query(
    'INSERT INTO clientes (nombre, telefono) VALUES ($1, $2) RETURNING id',
    [nombre, tel]
  );
  ids.push(rows[0].id);
}

// 4 servicios para HOY (hora de Lima)
const servicios = [
  [ids[0], 'Instalación de punto de red', 'Av. Arequipa 1234, Lince',          -12.0850, -77.0330, '09:00'],
  [ids[1], 'Mantenimiento de servidor',   'Av. Javier Prado 2500, San Isidro', -12.0910, -77.0260, '11:00'],
  [ids[2], 'Revisión de cableado',        'Jr. de la Unión 500, Cercado',      -12.0464, -77.0305, '14:30'],
  [ids[0], 'Configuración de router',     'Av. Arequipa 1234, Lince',          -12.0850, -77.0330, '16:00'],
];
for (const [cli, desc, dir, lat, lng, hora] of servicios) {
  await pool.query(
    `INSERT INTO servicios (cliente_id, tecnico_id, descripcion, direccion, latitud, longitud, fecha_programada)
     VALUES ($1, $2, $3, $4, $5, $6,
             (((now() AT TIME ZONE 'America/Lima')::date)::timestamp + $7::time) AT TIME ZONE 'America/Lima')`,
    [cli, tec.id, desc, dir, lat, lng, hora]
  );
}

console.log('Datos de prueba creados. Login: tecnico@demo.com / tecnico123');
await pool.end();
