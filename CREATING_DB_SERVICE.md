# 🗄️ Creando Base de Datos PostgreSQL como Servicio en Railway

## 📋 Resumen rápido

Vas a crear una **Persistent PostgreSQL Database** en Railway que:
- Se conectará automáticamente a tu backend
- Almacenará todos los datos de ATRIOS (servicios, clientes, evidencia, etc.)
- Sobrevivirá reinicios y desplegues
- Railway te dará una `DATABASE_URL` lista para usar

---

## 🛤️ Paso a paso en el panel de Railway

### 1. Ve a tu proyecto en Railway
- Dashboard → Tu proyecto ATRIOS
- Deberías ver dos servicios: **Backend** y **Frontend**

### 2. Añade la base de datos
1. Haz clic en **Add New Service** → **Database** → **PostgreSQL**
2. Railway creará automáticamente:
   - Un contenedor PostgreSQL
   - Una red interna entre servicios
   - La variable de entorno `DATABASE_URL`

### 3. Configuración automática
Railway hará esto automáticamente:

```bash
# Ejemplo de qué DATABASE_URL verás:
postgresql://postgres:password@containers.proxy.runningrailway.internal:5432/railway

# Esto se agregará automaticamente a las variables del servicio Backend
```

### 4. Verificar la conexión
En la terminal de Railway (Backend service), ejecuta:

```bash
railway variables
```

Deberías ver algo como:
```
DATABASE_URL: postgresql://postgres:******@containers.proxy.runningrailway.internal:5432/railway
```

---

## 🔧 Paso 3: Ejecutar migraciones y seeding

Ahora ejecuta los scripts que ya vienen en el proyecto:

```bash
# En la terminal de Railway (Backend service)
npm run db:init
npm run db:schema
npm run db:seed
```

### ¿Qué hace cada uno?

| Comando | Descripción |
|---|---|
| `npm run db:init` | Inicializa el cliente de base de datos (usa `pg`) |
| `npm run db:schema` | Ejecuta `sql/schema.sql` para crear tablas |
| `npm run db:seed` | Ejecuta `scripts/seed.js` para insertar datos técnicos y de prueba |

### Verificar que todo funcionó

Ejecuta el health check:

```bash
# En Railway terminal
curl -s https://tu-backend.up.railway.app/api/health
```

Deberías ver un JSON con el estado:
```json
{
  "status": "ok",
  "database": "connected"
}
```

---

## 🌐 Paso 4: Verificar conexión desde el frontend

El frontend usa Supabase para autenticación y storage, pero el backend usa PostgreSQL directo para la lógica de servicios.

**No necesitas cambiar nada en el frontend** - las Supabase keys ya vienen en `.env.example`.

Solo asegúrate de que el backend tenga la `DATABASE_URL` correcta y los endpoints funcionen:

| Endpoint | URL esperada | Para probar |
|---|---|---|
| `GET /api/health` | `https://tu-backend.up.railway.app/api/health` | Verifica BD conectada |
| `GET /api/servicios?fecha=YYYY-MM-DD` | Agenda del día |
| `POST /api/auth/login` | `tecnico@demo.com / tecnico123` |

---

## 📝 Paso 5: Datos de prueba (seed)

Después de `npm run db:seed`, tendrás estos datos de prueba:

| Usuario | Rol | Contraseña |
|---|---|---|
| `tecnico@demo.com` | técnico | `tecnico123` |
| (Otros usuarios según seed.js) | | |

Prueba el login:
```bash
# Usando curl
curl -X POST https://tu-backend.up.railway.app/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"tecnico@demo.com","password":"tecnico123"}'
```

Deberías recibir un JWT token.

---

## 🔄 Paso 6: Actualizaciones futuras

Cuando hagas cambios y hagas push a GitHub:

1. Railway detecta el cambio
2. Reconstruye los contenedores
3. **La BD persiste** - tus datos no se pierden
4. Ejecuta migraciones si es necesario:

```bash
# Opcional: si agregaste nuevas tablas
railway run npm run db:schema
```

---

## ⚠️ Problemas comunes

### 1. "Database connection failed"
- Verifica que `DATABASE_URL` no tenga espacios extra
- Asegúrate de haber ejecutado `npm run db:schema` después de crear la BD
- La URL debe tener formato: `postgresql://usuario:contrasena@host:puerto/nombre_bd`

### 2. "Table already exists"
- Si ejecutaste `db:schema` dos veces, está bien - PostgreSQL es idempotente
- Si quieres resetear: `drop database railway; create database railway;` (via Railway dashboard)

### 3. "Seed failed"
- Revisa la consola de Railway para errores del `seed.js`
- Normalmente es por constraints de clave foránea

### 4. Variables no se ven
- En Railway, ve a **Variables** del servicio Backend
- Asegúrate de que la Base de datos esté "attached" al servicio correcto
- A veces requiere `railway restart`

---

## 💡 Consejos adicionales

### Conexión directa (opcional)
Si quieres conectar herramientas externas (PGAdmin, DBeaver, etc.):

1. En Railway Dashboard → Base de datos → **Connect**
2. Copiar la URL de conexión
3. Agregar tu IP a la lista de allowed hosts (si Railway lo requiere)

### Backup y restauración
- Railway hace backups automáticos de bases de datos Persistent
- Puedes exportar desde el dashboard en cualquier momento
- Para restore: `railway db restore <backup-id>`

### Multiple environments
Si quieres separar BD de desarrollo y producción:
- Railway te permite tener entornos diferentes (Development, Production)
- Cada uno con su propia DATABASE_URL

---

## ✅ Checklist completado cuándo:

- [ ] Servicio PostgreSQL creado en Railway
- [ ] `DATABASE_URL` aparece en variables del backend
- [ ] Ejecutaste `npm run db:schema` sin errores
- [ ] Ejecutaste `npm run db:seed` sin errores
- [ ] `GET /api/health` responde `database: connected`
- [ ] Login de prueba funciona con `tecnico@demo.com / tecnico123`

---

## 🛠️ Comandos útiles Railway

```bash
# Ver todas las variables del servicio
railway variables

# Ver logs de la base de datos
railway logs

# Reiniciar servicio (aplica cambios nuevos)
railway restart

# Ejecutar comando en el contenedor
railway run npm run db:schema

# Abrir la BD en el dashboard
railway db open
```

---

*Esta guía complementa la DEPLOY_GUIDE_RAILWAY.md anterior. La base de datos es el corazón del monolito ATRIOS - sin ella, los endpoints de servicios no funcionarán.*