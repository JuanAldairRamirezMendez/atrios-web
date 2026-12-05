import Dexie from 'dexie';

export const db = new Dexie('agenda_tecnica');

db.version(1).stores({
  servicios: 'id, fecha, fecha_programada', // caché de la agenda
  detalles: 'id',                           // caché del detalle (registros y evidencias del servidor)
  cola: 'id, creado, tipo',                 // acciones pendientes de enviar
  fotos: 'id, servicioId',                  // fotos pendientes de subir (Blob)
});

// v2: los IDs de orden pasan a ser cadenas (EspoCRM usa IDs tipo "67a1...").
// Se limpia la caché antigua para no mezclar IDs numéricos con cadenas.
// La cola y las fotos pendientes se conservan.
db.version(2)
  .stores({
    servicios: 'id, fecha, fecha_programada',
    detalles: 'id',
    cola: 'id, creado, tipo',
    fotos: 'id, servicioId',
  })
  .upgrade(async (tx) => {
    await tx.table('servicios').clear();
    await tx.table('detalles').clear();
  });
