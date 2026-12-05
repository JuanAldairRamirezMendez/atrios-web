# 📚 Guía de Despliegue en Railway con Supabase

## 🏗️ Resumen del Proyecto ATRIOS con Supabase

**ATRIOS** usa Supabase como base de datos principal, almacenamiento y autenticación. Esta guía cubre el despliegue completo en Railway usando Supabase como backbone.

### Arquitectura:
- **Supabase PostgreSQL** - Base de datos principal con tablas HU-03/HU-04
- **Supabase Auth** - Login con email/contraseña (ya viene configurado)
- **Supabase Storage bucket `fotos`** - Evidencias fotográficas
- **Backend Node.js/Express** - Lógica de negocio, proxy de API
- **Frontend React/Vite** - Interfaz de usuario, consume Supabase directamente

---

## 🚀 Paso 1: Preparar el Repositorio en GitHub

El repositorio ya está subido:
- **URL**: https://github.com/JuanAldairRamirezMendez/atrios-web
- ✅ `.env` excluido por `.gitignore`
- ✅ Código listo para Railway

---

## 🗄️ Paso 2: Configurar Proyecto en Supabase

Antes de desplegar en Railway, configura tu proyecto Supabase:

### 1. Crear proyecto Supabase
- Ve a [supabase.com/dashboard](https://supabase.com/dashboard)
- Crea un nuevo proyecto (ej: `atrios-db`)
- Anota estos datos (los usarás en Railway):

| Variable | De dónde obtenerla |
|---|---|
| `SUPABASE_URL` | Configuración → API keys |
| `SUPABASE_ANON_KEY` | Configuración → API keys (clave publishable) |
| `SUPABASE_SERVICE_ROLE_KEY` | Configuración → API keys (clave secreta, solo backend) |

### 2. Configurar Autenticación
- En Supabase Dashboard → Authentication → Settings
- Habilita **Email** provider
- Configura URLs de redirect:
  - `http://localhost:5173/login` (desarrollo)
  - `https://tu-frontend.up.railway.app/login` (producción)

### 3. Crear bucket de Storage `fotos`
- Dashboard → Storage → New Bucket
- **Name**: `fotos`
- **Public bucket**: ❌ No (usamos signed URLs)
- **File size limit**: 10MB
- **Allowed MIME types**: `image/*, video/*`

### 4. Ejecutar SQL de migración
En Supabase SQL Editor, ejecuta el schema que viene en el proyecto:

```sql
-- Ejecutar desde: backend/sql/schema.sql o el contenido adecuado
-- Las tablas deben coincidir con lo que espera tu backend Express + pg
```

**Schema esencial (resumen):**
- `profiles` - Perfiles de usuario (extends Auth)
- `servicios` - Tabla de servicios técnicos
- `clientes` - Clientes CRM
- `evidencias` - Referencias a fotos en storage

---

## 🛤️ Paso 3: Despliegue en Railway

### 3.1 Crear proyecto en Railway
1. Ve a [railway.app/dashboard](https://railway.app/dashboard)
2. New Project → Deploy from GitHub → selecciona `atrios-web`
3. Railway detectará los servicios: Backend y Frontend

### 3.2 Configurar variables de entorno

#### 🟢 Servicio Backend (Node.js/Express)

| Variable | Valor | Descripción |
|---|---|---|
| `DATABASE_URL` | `postgresql://postgres:PASSWORD@db.pooler.supabase.com:6543/postgres` | Conexión directa a Supabase Postgres |
| `JWT_SECRET` | `4£<06CTj(`,reYTRJU14dFIVGQ7jWkuTR4$!P=s-~)wl0L(3j1` | Clave firma tokens |
| `JWT_EXPIRES_IN` | `12h` | Expiración sesión |
| `APP_TIMEZONE` | `America/Lima` | Zona horaria |
| `CORS_ORIGIN` | `https://tu-frontend.up.railway.app` | Origen del frontend |
| `SUPABASE_URL` | `https://TU-PROYECTO.supabase.co` | URL del proyecto Supabase |
| `SUPABASE_ANON_KEY` | `sb_publishable_...` | Clave pública Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | `sb_secret_...` | ⚠️ Clave secreta solo backend |
| `PORT` | `3000` | Puerto Railway |

#### 🟢 Servicio Frontend (Static/Vite)

| Variable | Valor | Descripción |
|---|---|---|
| `VITE_SUPABASE_URL` | `https://TU-PROYECTO.supabase.co` | URL del proyecto Supabase |
| `VITE_SUPABASE_ANON_KEY` | `sb_publishable_uMpYpDgbystiTPoTq58x3w_qLdZg61w` | Clave pública (siempre pública) |
| `VITE_API_URL` | `/api` o `https://tu-backend.up.railway.app` | Base API del backend |

### 3.3 Conexión Backend → Supabase PostgreSQL

La variable `DATABASE_URL` apunta a Supabase's pooled PostgreSQL:

```text
postgresql://postgres:PASSWORD@db.pooler.supabase.com:6543/postgres
```

**Importante**: Tu backend ya usa `pg` package y `DATABASE_URL`. Con Supabase, funciona así:

```javascript
// Ejemplo de uso en src/server.js o routes
const { Pool } = require('pg');
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});
```

**Todas las queries existentes** (`/api/servicios`, `/api/auth/login`, etc.) seguirán funcionando porque Supabase usa PostgreSQL estándar.

### 3.4 Configurar CORS en Backend

El backend ya tiene configurado:
```js
cors: {
  origin: process.env.CORS_ORIGIN, // http://localhost:5173 o la URL de Railway
  credentials: true,
}
```

Asegúrate de que `CORS_ORIGIN` en Railway sea exactamente la URL del frontend desplegado.

---

## 🔐 Paso 4: Flujo de Autenticación

### 4.1 Login en el frontend

El frontend usa Supabase Auth:

```javascript
// src/auth.js o componente de login
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.VITE_SUPABASE_URL,
  process.env.VITE_SUPABASE_ANON_KEY
);

// Login
const { data, error } = await supabase.auth.signInWithPassword({
  email: 'tecnico@demo.com',
  password: 'tecnico123',
});
```

### 4.2 Login de prueba

- **Usuario**: `tecnico@demo.com`
- **Contraseña**: `tecnico123`

Estos datos ya vienen seedgeados o puedes crear nuevos usuarios en Supabase Dashboard → Authentication → Users.

### 4.3 Protección de rutas

Usa el middleware o context React:

```javascript
// Verificar sesión en componentes
const { data: { session } } = await supabase.auth.getSession();
```

---

## 📸 Paso 5: Subida de Fotos (Storage)

El proyecto usa Supabase Storage para evidencias. El flujo es:

### 5.1 Firmas URL (signed URLs) - Flujo actual

El backend ya tiene endpoints para esto:

| Endpoint | Descripción |
|---|---|
| `POST /api/servicios/:id/evidencias/firma` | Permiso temporal para subir foto |
| `POST /api/servicios/:id/evidencias` | Guardar metadatos + CRM |

### 5.2 Flujo completo en frontend

```javascript
// 1. Obtener firma temporal
const { data: { signedUrl } } = await supabase.storage
  .from('fotos')
  .createSignedUrl(path, 60); // 60 segundos validez

// 2. Subir foto directamente
await fetch(signedUrl, {
  method: 'PUT',
  body: file,
  headers: { 'Content-Type': file.type }
});

// 3. Guardar metadatos en BD
await supabase
  .from('evidencias')
  .insert({ servicio_id, url: path, nombre: file.name });
```

### 5.3 Configuración CORS Storage

En Supabase Dashboard → Storage → `fotos` bucket:
- **File size limit**: 10MB
- **Allowed MIME types**: `image/*, application/*, video/*`
- **Access type**: Private (usamos signed URLs)

---

## 🗂️ Paso 6: Estructura de Tablas en Supabase

Ejecuta este SQL en Supabase SQL Editor para crear las tablas necesarias:

```sql
-- Tabla de perfiles (extiende auth.users)
CREATE TABLE profiles (
  id UUID REFERENCES auth.users ON DELETE CASCADE PRIMARY KEY,
  nombre VARCHAR(100) NOT NULL,
  rol VARCHAR(20) NOT NULL DEFAULT 'tecnico',
  telefono VARCHAR(20),
  created_at TIMESTAMP DEFAULT now(),
  updated_at TIMESTAMP DEFAULT now()
);

-- Tabla de servicios (HU-03 y HU-04)
CREATE TABLE servicios (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  cliente_id UUID REFERENCES clients(id),
  tecnico_id UUID REFERENCES profiles(id),
  fecha DATE NOT NULL,
  hora_inicio TIME,
  hora_fin TIME,
  estado VARCHAR(20) DEFAULT 'pendiente',
  observaciones TEXT,
  created_at TIMESTAMP DEFAULT now(),
  updated_at TIMESTAMP DEFAULT now()
);

-- Tabla de evidencias (vinculada a storage)
CREATE TABLE evidencias (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  servicio_id UUID REFERENCES servicios(id) ON DELETE CASCADE,
  url_storage TEXT NOT NULL, -- Ruta en Supabase Storage
  descripcion TEXT,
  subido_por UUID REFERENCES profiles(id),
  created_at TIMESTAMP DEFAULT now()
);

-- Tabla de clientes (CRM)
CREATE TABLE clients (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  nombre VARCHAR(100) NOT NULL,
  email VARCHAR(100),
  telefono VARCHAR(20),
  direccion TEXT,
  created_at TIMESTAMP DEFAULT now()
);
```

**O alternativo**: Ejecutar `npm run db:schema` en Railway, pero apuntando el `DATABASE_URL` a Supabase.

---

## 🔄 Paso 7: Flujo de Trabajo Completo

### Desarrollo Local:
```bash
# 1. Variables de entorno
cp backend/.env.example backend/.env  # completar Supabase keys
cp frontend/.env.example frontend/.env  # completar VITE_SUPABASE_*

# 2. Iniciar servicios
npm run dev  # backend en puerto 3000
# En otro terminal:
npm run dev  # frontend en puerto 5173 (proxy /api → localhost:3000)

# 3. Login: http://localhost:5173/login
# Usuario: tecnico@demo.com / contraseña: tecnico123
```

### Despliegue en Railway:
1. Push a GitHub ✅
2. Railway detecta cambios
3. Despliega backend con variables de Supabase
4. Despliega frontend con VITE_SUPABASE_*
5. URLs:
   - Frontend: `https://atrios-front.up.railway.app`
   - Backend: `https://atrios-back.up.railway.app`
   - API: `https://atrios-back.up.railway.app/api/...`

### Producción:
- Todas las auth, storage y DB van a Supabase
- Backend solo expone APIs REST
- Frontend consume Supabase directamente + API backend

---

## ⚠️ Problemas Comunes Supabase + Railway

### 1. "Invalid login credentials"
- Verifica que el usuario exista en Supabase Auth
- Revisa que la contraseña sea correcta
- Configura el provider de Email en Supabase Dashboard

### 2. "Storage bucket not found"
- Confirma que el bucket `fotos` existe en Supabase
- Verifica las MIME types y size limits
- Usa signed URLs para uploads

### 3. "CORS policy blocked"
- `CORS_ORIGIN` debe ser exactamente la URL de Railway del frontend
- Incluir `https://` y el dominio correcto

### 4. "Database connection failed"
- `DATABASE_URL` debe tener formato Supabase: `postgresql://...@db.pooler.supabase.com:6543/postgres`
- Verifica que el usuario de Supabase tenga permisos sobre las tablas

### 5. "Row-level security (RLS) error"
- En Supabase, RLS está enabled por defecto en tablas nuevas
- Deshabilita temporalmente si desarrollando rápido:
  ```sql
  ALTER TABLE servicios DISABLE ROW LEVEL SECURITY;
  ALTER TABLE evidencias DISABLE ROW LEVEL SECURITY;
  ALTER TABLE profiles DISABLE ROW LEVEL SECURITY;
  ```
- Para producción, configura políticas RLS apropiadas

---

## 💡 Consejos y Mejores Prácticas

### 1. Seguridad
- ✅ `SUPABASE_ANON_KEY` es solo para frontend (nunca exp secretos)
- ✅ `SUPABASE_SERVICE_ROLE_KEY` solo en backend (tiene permisos completos)
- ✅ Nunca commitear `.env` files - Railway las gestiona por variables
- ✅ Usar signed URLs en lugar de hacer buckets públicos

### 2. Performance
- Supabase Pooler (`db.pooler.supabase.com`) maneja conexiones pooling
- El backend usa `pg` con conexión pooling automática
- Indexar columnas que se filtran frecuentemente (`.ilike`, `.eq`)

### 3. Backup y Maintenance
- Railway hace backups automáticos de la BD de Supabase
- Supabase tiene point-in-time recovery en plan Pro
- Para exports manuales: Dashboard → Database → SQL Dump

### 4. Escalado
- Supabase escala automáticamente (PostgreSQL + GoTrue + Storage)
- Railway escalas los contenedores Node/Vite independientemente
- Para mucho tráfico: considerar Supabase Edge Functions para lógica compleja

---

## ✅ Checklist Final de Despliegue

- [ ] Proyecto Supabase creado con Authentication habilitado
- [ ] Bucket `fotos` creado en Supabase Storage
- [ ] Schema SQL ejecutado en Supabase (tablas: profiles, servicios, evidencias, clients)
- [ ] Repositorio subido a GitHub ✅
- [ ] Proyecto Railway creado desde GitHub
- [ ] VariablesBackend configuradas (DATABASE_URL, SUPABASE_URL, SUPABASE_ANON_KEY, JWT_SECRET, CORS_ORIGIN)
- [ ] VariablesFrontend configuradas (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_API_URL)
- [ ] Login de prueba: `tecnico@demo.com / tecnico123` funciona
- [ ] Health check: `GET /api/health` responde `database: connected`
- [ ] Subida de fotos probada en Supabase Storage
- [ ] Endpoints API funcionando: `/api/servicios`, `/api/auth/login`

---

## 📞 Enlaces Útiles

- **Supabase Dashboard**: https://supabase.com/dashboard
- **Repositorio GitHub**: https://github.com/JuanAldairRamirezMendez/atrios-web
- **Railway Docs**: https://docs.railway.app
- **Supabase Docs**: https://supabase.com/docs
- **Schema SQL**: `backend/sql/schema.sql` (adjunto en proyecto)

---

## 🎯 Diferencia: MySQL vs Supabase PostgreSQL

| Aspecto | MySQL/SQL Server | **Supabase PostgreSQL** |
|---|---|---|
| **Tipo** | Base de datos standalone | BaaS (Backend as a Service) |
| **Autenticación** | Propia o external | Integrada con Auth (OAuth, Email, Social) |
| **Storage** | Sistema de archivos propio | Supabase Storage + S3 compatible |
| **RPC / Realtime** | No nativo | Sí - websockets en tiempo real |
| **ORM/Client** | Sequelize, TypeORM, pg | `@supabase/supabase-js` + `pg` |
| **RLS** | Opicional | Built-in por tabla |
| **Coste** | Servidor propio + mantenimiento | Free tier generoso, luego por uso |

**Conclusión**: Supabase es más rápido de configurar, incluye auth+storage, y tu código actual usa `pg` así que funciona de forma transparente.

---
*Guía completa para despliegue ATRIOS en Railway usando Supabase como base de datos, autenticación y almacenamiento.*