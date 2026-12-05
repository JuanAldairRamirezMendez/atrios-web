-- Migraciones idempotentes para bases de datos ya existentes.
-- Se ejecutan SIEMPRE al arrancar el contenedor (init-db.js), después del schema.
-- No borran datos: solo añaden columnas, relajan FKs y convierten estados.

-- 1) Mapeo técnico de la app -> usuario de EspoCRM.
ALTER TABLE tecnicos ADD COLUMN IF NOT EXISTS espo_user_id TEXT;

-- 2) Estados: del enum local (pendiente/en_proceso/finalizado) a texto con
--    los estados reales de WorkOrder en EspoCRM.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'servicios'
      AND column_name = 'estado' AND udt_name = 'estado_servicio'
  ) THEN
    ALTER TABLE servicios ALTER COLUMN estado DROP DEFAULT;
    ALTER TABLE servicios ALTER COLUMN estado TYPE TEXT USING estado::text;
    UPDATE servicios SET estado = CASE estado
      WHEN 'pendiente'  THEN 'Pending'
      WHEN 'en_proceso' THEN 'InProgress'
      WHEN 'finalizado' THEN 'Completed'
      ELSE estado END;
    ALTER TABLE servicios ALTER COLUMN estado SET DEFAULT 'Pending';
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'servicio_estado_historial'
      AND column_name = 'estado' AND udt_name = 'estado_servicio'
  ) THEN
    ALTER TABLE servicio_estado_historial ALTER COLUMN estado TYPE TEXT USING estado::text;
    UPDATE servicio_estado_historial SET estado = CASE estado
      WHEN 'pendiente'  THEN 'Pending'
      WHEN 'en_proceso' THEN 'InProgress'
      WHEN 'finalizado' THEN 'Completed'
      ELSE estado END;
  END IF;
END $$;

-- 3) servicio_id pasa a TEXT para aceptar IDs de EspoCRM (cadenas).
ALTER TABLE servicio_estado_historial DROP CONSTRAINT IF EXISTS servicio_estado_historial_servicio_id_fkey;
ALTER TABLE servicio_estado_historial ALTER COLUMN servicio_id TYPE TEXT USING servicio_id::text;

ALTER TABLE registros_atencion DROP CONSTRAINT IF EXISTS registros_atencion_servicio_id_fkey;
ALTER TABLE registros_atencion ALTER COLUMN servicio_id TYPE TEXT USING servicio_id::text;
ALTER TABLE registros_atencion ADD COLUMN IF NOT EXISTS espo_note_id TEXT;

ALTER TABLE evidencias DROP CONSTRAINT IF EXISTS evidencias_servicio_id_fkey;
ALTER TABLE evidencias DROP CONSTRAINT IF EXISTS evidencias_cliente_id_fkey;
ALTER TABLE evidencias ALTER COLUMN servicio_id TYPE TEXT USING servicio_id::text;
ALTER TABLE evidencias ALTER COLUMN cliente_id DROP NOT NULL;
ALTER TABLE evidencias ALTER COLUMN storage_path DROP NOT NULL;
ALTER TABLE evidencias ALTER COLUMN url DROP NOT NULL;
ALTER TABLE evidencias ADD COLUMN IF NOT EXISTS espo_attachment_id TEXT;
ALTER TABLE evidencias ADD COLUMN IF NOT EXISTS nombre TEXT;
ALTER TABLE evidencias ADD COLUMN IF NOT EXISTS tecnico_id BIGINT;

ALTER TABLE crm_historial DROP CONSTRAINT IF EXISTS crm_historial_servicio_id_fkey;
ALTER TABLE crm_historial DROP CONSTRAINT IF EXISTS crm_historial_cliente_id_fkey;
ALTER TABLE crm_historial ALTER COLUMN servicio_id TYPE TEXT USING servicio_id::text;
ALTER TABLE crm_historial ALTER COLUMN cliente_id DROP NOT NULL;
ALTER TABLE crm_historial ALTER COLUMN referencia_id TYPE TEXT USING referencia_id::text;
