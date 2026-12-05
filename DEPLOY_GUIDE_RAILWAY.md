# 📚 Guía de Despliegue en Railway - ATRIOS (Monolito)

## 🏗️ Resumen del Proyecto

**ATRIOS** es un monolito con arquitectura cliente-servidor:

- **Backend**: Node.js + Express (puerto 3000), PostgreSQL, Supabase Auth/Storage
- **Frontend**: React + Vite + Tailwind (puerto 5173), proxy `/api` → backend
- **Base de datos**: PostgreSQL (local o Supabase)
- **Almacenamiento**: Supabase Storage bucket `fotos`

---

## 🚀 Paso 1: Subir código a GitHub (✅ Ya hecho)

El repositorio está en: `https://github.com/JuanAldairRamirezMendez/atrios-web`

**Importante**: El archivo `.env` **no** se sube al repositorio. Las variables de entorno se configuran en Railway.

---

## 📡 Paso 2: Crear el Proyecto en Railway

1. Ve a [railway.app](https://railway.app) y crea una cuenta
2. Haz clic en **New Project** → **Deploy from GitHub**
3. Selecciona tu repositorio `atrios-web`
4. Railway detectará automáticamente los dos servicios necesarios

---

## 🛤️ Paso 3: Configurar Variables de Entorno en Railway

Railway creará dos servicios automáticamente. Configura las variables en el panel de Railway (Variables → Add Variable):

### Servicio Backend (Node)

| Variable | Valor | Descripción |
|---|---|---|
| `DATABASE_URL` | `postgresql://postgres:PASSWORD@containers.proxy.runningrailway.internal:5432/railway` | Se genera automáticamente Railway Persistent DB |
| `JWT_SECRET` | `4£<06CTj(`,reYTRJU14dFIVGQ7jWkuTR4$!P=s-~)wl0L(3j1` | Clave firma JWT (cambiar por una segura) |
| `JWT_EXPIRES_IN` | `12h` | Expiración token |
| `APP_TIMEZONE` | `America/Lima` | Zona horaria |
| `CORS_ORIGIN` | `https://tu-frontend.up.railway.app` | URL del frontend Railway |
| `SUPABASE_URL` | `https://TU-PROYECTO.supabase.co` | Desde Supabase Dashboard |
| `SUPABASE_ANON_KEY` | `sb_publishable_...` | Desde Supabase Dashboard (clave pública) |
| `SUPABASE_SERVICE_ROLE_KEY` | `sb_secret_...` | ⚠️ **Opcional** - Solo si necesitas operaciones de admin |
| `PORT` | `3000` | Puerto de Railway |

### Servicio Frontend (Static)

| Variable | Valor | Descripción |
|---|---|---|
| `VITE_SUPABASE_URL` | `https://TU-PROYECTO.supabase.co` | Desde Supabase Dashboard |
| `VITE_SUPABASE_ANON_KEY` | `sb_publishable_uMpYpDgbystiTPoTq58x3w_qLdZg61w` | Desde Supabase Dashboard |
| `VITE_API_URL` | `/api` | Opcional: en producción usar URL completa del backend |

---

## 🗄️ Paso 4: Configurar la Base de Datos PostgreSQL

Railway creará una base de datos PostgreSQL automáticamente. Sigue estos pasos:

1. En el panel de Railway, selecciona tu servicio **Backend**
2. Ve a la pestaña **Variables** y haz clic en **Add Database** → **PostgreSQL**
3. Railway asignará automáticamente `DATABASE_URL` con la URL completa
4. Ejecuta las migraciones:

```bash
# En la terminal de Railway (Backend service)
npm run db:init
npm run db:schema
npm run db:seed
```

**Alternativa usando Railway CLI**:
```bash
railway run npm run db:init
railway run npm run db:schema
railway run npm run db:seed
```

---

## 📦 Paso 5: Configurar Supabase Storage

El proyecto usa un bucket Supabase llamado `fotos` para subir evidencias:

1. Ve a [Supabase Dashboard](https://supabase.com/dashboard)
2. Selecciona tu proyecto
3. Haz clic en **Storage**
4. Crea un bucket nuevo:
   - **Name**: `fotos`
   - **Public bucket**: ✅ No (usamos signed URLs)
   - **File size limit**: 10MB
   - **Allowed MIME types**: image/*, video/*

**Importante**: Las keys de Supabase (`SUPABASE_URL` y `SUPABASE_ANON_KEY`) ya vienen en el `.env.example` y están configuradas para el proyecto actual. En Railway solo necesitas verificar que sean correctas.

---

## 🔧 Paso 6: Despliegue y URLs

Una vez configuradas las variables, Railway desplegará automáticamente:

- **Backend URL**: `https://tu-servicio.up.railway.app`
- **Frontend URL**: `https://tu-frontend.up.railway.app`
- **API Base**: `https://tu-servicio.up.railway.app/api`

**Verificar que el proxy funcione**:
El frontend tiene configurado en `vite.config.js`:
```js
const proxy = { '/api': { target: 'http://localhost:3000', changeOrigin: true } };
```

En producción de Railway, **el proxy de Vite no funciona** directamente. En su lugar:

1. El frontend builder por Vite tendrá la URL hardcodeada o usaremos una variable `VITE_API_URL`
2. O mejor: Configurar Railway para que el dominio sea personalizado y usar el patrón de redirección

**Opción recomendada para producción**:
Establecer `VITE_API_URL=https://tu-servicio.up.railway.app` en las variables del frontend, y en `src/api.js` tener:

```js
// src/api.js - ajustar para producción
const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3000';
```

---

## 🐛 Paso 7: Solución de Problemas Comunes

### 1. CORS Errors
- Verifica que `CORS_ORIGIN` en el backend sea exactamente `https://tu-frontend.up.railway.app`
- Agregar el origen en el archivo `src/index.css` o middleware Express si es necesario

### 2. Database Connection Failed
- Verifica que `DATABASE_URL` tenga el formato correcto
- Asegúrate de haber ejecutado `npm run db:schema` después de crear la DB
- En Railway, la DB se crea automáticamente pero requiere `npm run db:schema`

### 3. Supabase Storage Upload Failed
- Verifica que las keys `SUPABASE_URL` y `SUPABASE_ANON_KEY` sean correctas
- Confirma que el bucket `fotos` existe en Supabase
- Usa URLs firmas (signed URLs) para subir archivos

### 4. Login no funciona
- Verifica `JWT_SECRET` no esté vacío
- Revisa que `SUPABASE_AUTH` esté correctamente configurado
- El login de prueba es: `tecnico@demo.com / tecnico123`

### 5. Build falla en Frontend
- Limpia caché: `rm -rf node_modules && npm install`
- Verifica que `tailwindcss` versión 4 sea compatible con tu configuración

---

## 📋 Paso 8: Comandos Útiles en Railway

Ejecuta estos comandos en la terminal de Railway (Backend service):

```bash
# Ver logs en tiempo real
railway logs

# Reiniciar el servicio
railway restart

# Abrir la URL del servicio
railway open

# Ejecut comandos en el contenedor
railway run npm run dev
railway run npm run start

# Ver variables de entorno
railway variables
```

---

## 🎯 Checklist Final antes de producir

- [ ] Código subido a GitHub ✅
- [ ] Proyecto creado en Railway desde GitHub
- [ ] Variables de backend configuradas (DATABASE_URL, JWT_SECRET, Supabase keys)
- [ ] Variables de frontend configuradas (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY)
- [ ] Base de datos PostgreSQL creada y migraciones ejecutadas
- [ ] Bucket `fotos` creado en Supabase Storage
- [ ] CORS_ORIGIN configurado con la URL del frontend
- [ ] Login de prueba probado: `tecnico@demo.com / tecnico123`
- [ ] Endpoint `/api/health` responde `200 OK`
- [ ] Subida de fotos probada en Supabase Storage

---

## 📞 Enlaces Útiles

- **Repositorio GitHub**: https://github.com/JuanAldairRamirezMendez/atrios-web
- **Railway Docs**: https://docs.railway.app
- **Supabase Docs**: https://supabase.com/docs
- **Vite Proxy Config**: `frontend/vite.config.js` líneas 6 y 39

---

## 🔄 Flujo de Trabajo

1. **Desarrollo local**: `npm run dev` (backend) + `npm run dev` (frontend, proxy a localhost:3000)
2. **Despliegue**: Push a GitHub → Railway detecta y despliega automáticamente
3. **Producción**: Variables de entorno en Railway + Supabase configurado
4. **Actualizaciones**: `git push` → Railway reconstruye y reinicia

---

*Documento generado para despliegue en Railway - Monolito ATRIOS*