CREATE TYPE estado_servicio AS ENUM ('pendiente', 'en_proceso', 'finalizado');

CREATE TABLE clientes (
  id        BIGSERIAL PRIMARY KEY,
  nombre    VARCHAR(150) NOT NULL,
  telefono  VARCHAR(30)
);

CREATE TABLE tecnicos (
  id            BIGSERIAL PRIMARY KEY,
  nombre        VARCHAR(150) NOT NULL,
  email         VARCHAR(150) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL
);

CREATE TABLE servicios (
  id               BIGSERIAL PRIMARY KEY,
  cliente_id       BIGINT NOT NULL REFERENCES clientes(id),
  tecnico_id       BIGINT NOT NULL REFERENCES tecnicos(id),
  descripcion      TEXT NOT NULL,
  direccion        VARCHAR(255) NOT NULL,
  latitud          NUMERIC(9,6),
  longitud         NUMERIC(9,6),
  fecha_programada TIMESTAMPTZ NOT NULL,
  estado           estado_servicio NOT NULL DEFAULT 'pendiente',
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_servicios_tecnico_fecha ON servicios (tecnico_id, fecha_programada);

CREATE TABLE servicio_estado_historial (
  id              BIGSERIAL PRIMARY KEY,
  servicio_id     BIGINT NOT NULL REFERENCES servicios(id),
  estado          estado_servicio NOT NULL,
  cambiado_en     TIMESTAMPTZ NOT NULL,
  sincronizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE registros_atencion (
  id          BIGSERIAL PRIMARY KEY,
  client_uuid UUID UNIQUE NOT NULL,
  servicio_id BIGINT NOT NULL REFERENCES servicios(id),
  detalle     TEXT NOT NULL,
  creado_en   TIMESTAMPTZ NOT NULL
);

CREATE TABLE evidencias (
  id           BIGSERIAL PRIMARY KEY,
  client_uuid  UUID UNIQUE NOT NULL,
  cliente_id   BIGINT NOT NULL REFERENCES clientes(id),
  servicio_id  BIGINT NOT NULL REFERENCES servicios(id),
  storage_path TEXT NOT NULL,
  url          TEXT NOT NULL,
  mime_type    VARCHAR(50),
  tamano_bytes INTEGER,
  subido_en    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_evidencias_cliente ON evidencias (cliente_id, subido_en DESC);

CREATE TABLE crm_historial (
  id            BIGSERIAL PRIMARY KEY,
  cliente_id    BIGINT NOT NULL REFERENCES clientes(id),
  servicio_id   BIGINT REFERENCES servicios(id),
  tipo          VARCHAR(30) NOT NULL,
  referencia_id BIGINT,
  descripcion   TEXT,
  creado_en     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_crm_cliente ON crm_historial (cliente_id, creado_en DESC);
