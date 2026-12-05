-- Esquema base (instalación nueva).
-- Los estados usan los valores de WorkOrder de EspoCRM.
-- Las tablas de la app NO duplican entidades del CRM: solo guardan datos
-- propios (idempotencia offline, auditoría mínima y caché de demo local).

CREATE TABLE IF NOT EXISTS clientes (
  id        BIGSERIAL PRIMARY KEY,
  nombre    VARCHAR(150) NOT NULL,
  telefono  VARCHAR(30)
);

CREATE TABLE IF NOT EXISTS tecnicos (
  id            BIGSERIAL PRIMARY KEY,
  nombre        VARCHAR(150) NOT NULL,
  email         VARCHAR(150) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  espo_user_id  TEXT
);

CREATE TABLE IF NOT EXISTS servicios (
  id               BIGSERIAL PRIMARY KEY,
  cliente_id       BIGINT REFERENCES clientes(id),
  tecnico_id       BIGINT REFERENCES tecnicos(id),
  descripcion      TEXT NOT NULL,
  direccion        VARCHAR(255) NOT NULL,
  latitud          NUMERIC(9,6),
  longitud         NUMERIC(9,6),
  fecha_programada TIMESTAMPTZ NOT NULL,
  estado           TEXT NOT NULL DEFAULT 'Pending',
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_servicios_tecnico_fecha ON servicios (tecnico_id, fecha_programada);

CREATE TABLE IF NOT EXISTS servicio_estado_historial (
  id              BIGSERIAL PRIMARY KEY,
  servicio_id     TEXT NOT NULL,
  estado          TEXT NOT NULL,
  cambiado_en     TIMESTAMPTZ NOT NULL,
  sincronizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS registros_atencion (
  id           BIGSERIAL PRIMARY KEY,
  client_uuid  UUID UNIQUE NOT NULL,
  servicio_id  TEXT NOT NULL,
  detalle      TEXT NOT NULL,
  creado_en    TIMESTAMPTZ NOT NULL,
  espo_note_id TEXT
);

CREATE TABLE IF NOT EXISTS evidencias (
  id                 BIGSERIAL PRIMARY KEY,
  client_uuid        UUID UNIQUE NOT NULL,
  cliente_id         BIGINT REFERENCES clientes(id),
  tecnico_id         BIGINT REFERENCES tecnicos(id),
  servicio_id        TEXT NOT NULL,
  storage_path       TEXT,
  url                TEXT,
  espo_attachment_id TEXT,
  nombre             TEXT,
  mime_type          VARCHAR(50),
  tamano_bytes       INTEGER,
  subido_en          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_evidencias_cliente ON evidencias (cliente_id, subido_en DESC);

CREATE TABLE IF NOT EXISTS crm_historial (
  id            BIGSERIAL PRIMARY KEY,
  cliente_id    BIGINT REFERENCES clientes(id),
  servicio_id   TEXT,
  tipo          VARCHAR(30) NOT NULL,
  referencia_id TEXT,
  descripcion   TEXT,
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_crm_cliente ON crm_historial (cliente_id, creado_en DESC);
