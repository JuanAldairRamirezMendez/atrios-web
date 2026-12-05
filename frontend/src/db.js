import Dexie from 'dexie';

export const db = new Dexie('agenda_tecnica');

db.version(1).stores({
  servicios: 'id, fecha, fecha_programada', // caché de la agenda
  detalles: 'id',                           // caché del detalle (registros y evidencias del servidor)
  cola: 'id, creado, tipo',                 // acciones pendientes de enviar
  fotos: 'id, servicioId',                  // fotos pendientes de subir (Blob)
});
