import { z } from 'zod';

export const ESTADOS = ['pendiente', 'en_proceso', 'finalizado'];

export const cambioEstadoSchema = z.object({
  estado: z.enum(ESTADOS),
  // Hora real en el dispositivo (ISO 8601). Si no viene, se usa la del servidor.
  ts: z.string().datetime({ offset: true }).optional(),
});

export const registroSchema = z.object({
  client_uuid: z.string().uuid(),
  detalle: z.string().trim().min(1).max(5000),
  creado_en: z.string().datetime({ offset: true }).optional(),
});

export const evidenciaSchema = z.object({
  client_uuid: z.string().uuid(),
  storage_path: z.string().min(1).max(500),
  mime_type: z.string().max(50).default('image/jpeg'),
  tamano_bytes: z.number().int().positive().max(20 * 1024 * 1024).optional(),
});

// Pide permiso para subir una foto
export const firmaSchema = z.object({ client_uuid: z.string().uuid() });

const servicioId = z.coerce.number().int().positive();

// Acciones de la cola offline (POST /api/sync)
export const syncSchema = z.object({
  acciones: z
    .array(
      z.discriminatedUnion('tipo', [
        z.object({
          id: z.string(),
          tipo: z.literal('cambio_estado'),
          payload: cambioEstadoSchema.extend({ servicioId }),
        }),
        z.object({
          id: z.string(),
          tipo: z.literal('registro'),
          payload: registroSchema.extend({ servicioId }),
        }),
        z.object({
          id: z.string(),
          tipo: z.literal('evidencia'),
          payload: evidenciaSchema.extend({ servicioId }),
        }),
      ])
    )
    .max(200),
});
