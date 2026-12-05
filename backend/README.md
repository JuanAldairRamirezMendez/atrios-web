# Backend – Servicios Técnicos (HU-03 y HU-04)

## Puesta en marcha
```bash
npm install
cp .env.example .env        # edita DATABASE_URL, JWT_SECRET y las variables SUPABASE_*
createdb servicios_tecnicos # o créala desde pgAdmin
npm run db:schema           # crea tablas (requiere psql en el PATH)
npm run db:seed             # técnico y servicios de prueba para hoy
npm run dev
```
Login de prueba: `tecnico@demo.com` / `tecnico123`

## Endpoints
| Método | Ruta | Descripción |
|---|---|---|
| GET | /api/health | Estado del servidor y la BD |
| POST | /api/auth/login | Devuelve JWT |
| GET | /api/servicios?fecha=YYYY-MM-DD | Agenda del día |
| GET | /api/servicios/:id | Detalle con registros y evidencias |
| PATCH | /api/servicios/:id/estado | Cambiar estado |
| POST | /api/servicios/:id/registros | Registrar atención |
| POST | /api/servicios/:id/evidencias/firma | Permiso temporal para subir una foto a Supabase |
| POST | /api/servicios/:id/evidencias | Guardar metadatos de foto + CRM |
| POST | /api/sync | Procesar cola offline |
| GET | /api/clientes/:id/evidencias | Evidencias por cliente |
| GET | /api/clientes/:id/historial | Historial CRM |
