import { z } from 'zod';
import { ESTADOS } from './estados.js';

// Los IDs de EspoCRM son cadenas; los de la BD local son numéricos.
// Se aceptan ambos como string para que la API sea uniforme.
export const idSchema = z.string().min(1).max(64);

export const estadoSchema = z.object({
  estado: z.enum(ESTADOS),
  // Marca de tiempo del cliente (útil con acciones offline).
  ts: z.string().datetime({ offset: true }).optional(),
});

export const registroSchema = z.object({
  client_uuid: z.string().uuid(),
  detalle: z.string().trim().min(1).max(5000),
  creado_en: z.string().datetime({ offset: true }).optional(),
});

export const evidenciaSchema = z.object({
  client_uuid: z.string().uuid(),
  filename: z.string().max(200).optional(),
  mime_type: z.string().max(100).default('image/jpeg'),
  // Observación opcional que acompaña a la foto.
  nota: z.string().trim().max(1000).optional(),
  // Contenido del archivo en base64 (con o sin prefijo data:...;base64,).
  data_base64: z.string().min(1),
});

// Acciones de la cola offline (POST /api/sync).
// Las evidencias se envían aparte (POST /servicios/:id/evidencias) para no
// cargar fotos en el mismo cuerpo que el resto de acciones.
export const syncSchema = z.object({
  acciones: z
    .array(
      z.discriminatedUnion('tipo', [
        z.object({
          id: z.string(),
          tipo: z.literal('cambio_estado'),
          payload: estadoSchema.extend({ servicioId: idSchema }),
        }),
        z.object({
          id: z.string(),
          tipo: z.literal('registro'),
          payload: registroSchema.extend({ servicioId: idSchema }),
        }),
      ])
    )
    .max(200),
});
