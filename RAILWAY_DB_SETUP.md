# 🗄️ Configurando Base de Datos PostgreSQL en Railway (Dashboard)

## 🖥️ Usando el Panel Web de Railway (Recomendado)

Dado que el CLI está conectado a un proyecto diferente, te guiaré para crear la base de datos mediante el dashboard web de Railway.

---

## Paso 1: Accede a Railway

1. Ve a [railway.app/dashboard](https://railway.app/dashboard)
2. Inicia sesión con tu cuenta
3. Deberías ver tus proyectos

---

## Paso 2: Crear nuevo proyecto (si es necesario)

Si no ves tu proyecto ATRIOS:

1. Haz clic en **New Project**
2. Selecciona **Deploy from GitHub**
3. Elige tu repositorio: `JuanAldairRamirezMendez/atrios-web`
4. Wait for Railway to detect and set up the services

---

## Paso 3: Añadir Base de Datos PostgreSQL

### Desde el panel de tu proyecto:

1. En la barra lateral izquierda, haz clic en **Services**
2. Verás tu servicio **Backend** (Node.js/Express)
3. Haz clic en **Add New Service** (botón verde)
4. Selecciona **Database** → **PostgreSQL**

### Railway creará automáticamente:

- ✅ Un contenedor PostgreSQL
- ✅ Una red interna entre tu backend y la BD
- ✅ La variable `DATABASE_URL` en las variables de entorno
- ✅ Un volumen persistente (los datos sobreviven reinicios)

---

## Paso 4: Ver la DATABASE_URL

Después de crear la base de datos:

1. Ve a la pestaña **Variables** de tu servicio **Backend**
2. Busca la variable **DATABASE_URL**
3. Debería tener un valor como:

```text
postgresql://postgres:contraseña_secreta@containers.proxy.runningrailway.internal:5432/railway
```

**Este es el valor que tu backend ya espera** - solo copiar y pegar, Railway lo hace automático.

---

## Paso 5: Ejecutar migraciones y seeding

Abre la terminal integrada en Railway:

1. Ve a tu servicio **Backend**
2. Haz clic en **Terminal** (icono de `</>`)
3. Ejecuta los comandos uno por uno:

```bash
# 1. Inicializar
npm run db:init

# 2. Crear tablas (ejecuta sql/schema.sql)
npm run db:schema

# 3. Insertar datos de prueba (técnicos, servicios, etc.)
npm run db:seed
```

### Verificar que funcionó:

```bash
# Health check
curl -s https://tu-backend.up.railway.app/api/health
```

Deberías ver:
```json
{
  "status": "ok",
  "database": "connected"
}
```

---

## Paso 6: Probar el login

Con la BD conectada y seeded:

```bash
# Probar login de prueba
curl -X POST https://tu-backend.up.railway.app/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"tecnico@demo.com","password":"tecnico123"}'
```

Deberías recibir un JWT token en respuesta.

---

## 🔄 Qué sucede al desplegar futuras veces

### Flujo normal:
1. Haces `git push` a GitHub
2. Railway detecta el cambio
3. Reconstruye el contenedor del backend
4. **La BD persiste** - tus datos no se pierden
5. Las migraciones solo se ejecutan si cambias `sql/schema.sql`

### Si agregas nuevas tablas:
Después de hacer push y Railway reconstruye:

```bash
# En la terminal de Railway
railway run npm run db:schema
```

(Si ya ejecutaste antes, es idempotente - PostgreSQL no creará tablas duplicadas)

---

## ⚠️ Solución de problemas

### "Connection refused" o "Database not found"
- Verifica que `DATABASE_URL` sea exactamente el que Railway te dio
- Asegúrate de haber creado la BD antes de ejecutar migrations
- A veces requiere `railway restart` después de crear la BD

### "Table already exists"
- Está bien - PostgreSQL es idempotente
- Si quieres resetear completamente, ve a la BD en dashboard → **Reset**

### Variables no aparecen
- Asegúrate de que el servicio de Base de datos esté "attached" al servicio Backend
- En Railway, las BDs creadas se conectan automáticamente al mismo proyecto
- Revisa que ambos servicios (Backend + DB) estén en el mismo entorno

### Error en `db:seed`
- Revisa la consola para ver qué fila falló
- Normalmente es por datos duplicados o constraints
- Puedes reejecutar `npm run db:seed` tranquilamente

---

## 💡 Consejos avanzados

### Multiple environments
Railway permite tener entornos diferentes:
- **Production**: BD con tus datos reales
- **Development**: Puedes crear otra BD para testing

Para cambiar entre entornos, usa la selección en la esquina superior derecha del dashboard.

### Backup manual
1. Ve a tu Base de datos en Railway Dashboard
2. Haz clic en **Backups**
3. Puedes crear un backup manual antes de cambios mayores
4. Para restore: Dashboard → Database → Restore from backup

### Conexión externa (PGAdmin, DBeaver, etc.)
Si necesitas conectar herramientas externas:
1. En Dashboard → Database → **Connect**
2. Copiar la URL de conexión
3. Agregar tu IP a la lista de allowed hosts si es necesario
4. Usar cualquier cliente PostgreSQL con esa URL

---

## ✅ Checklist de éxito

- [ ] Servicio PostgreSQL creado en Railway Dashboard
- [ ] `DATABASE_URL` visible en variables del Backend
- [ ] Ejecutaste `npm run db:schema` exitoso
- [ ] Ejecutaste `npm run db:seed` exitoso
- [ ] `GET /api/health` responde `database: connected`
- [ ] Login `tecnico@demo.com / tecnico123` funciona
- [ ] Frontend puede conectarse al backend via `/api/health`

---

## 📞 Enlaces rápidos

- **Dashboard Railway**: https://railway.app/dashboard
- **Tu repositorio GitHub**: https://github.com/JuanAldairRamirezMendez/atrios-web
- **Guía completa**: DEPLOY_GUIDE_RAILWAY.md
- **Script de migraciones**: backend/sql/schema.sql, backend/scripts/

---

*La base de datos es el componente crítico del monolito ATRIOS. Una vez configurada correctamente, todos los endpoints API funcionarán normalmente.*