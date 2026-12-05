# Frontend ATRIOS – Agenda del técnico (HU-03 y HU-04)

Diseño de Figma ("Vista de técnico") conectado al backend. React + Vite + Tailwind 4, PWA,
offline con IndexedDB (Dexie) y fotos en Supabase Storage.

## Puesta en marcha
```powershell
npm install
copy .env.example .env     # completa VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY
npm run dev                # http://localhost:5173  (el backend debe estar en el puerto 3000)
```
Login de prueba: `tecnico@demo.com` / `tecnico123`

## Probar la PWA y el modo offline
```powershell
npm run build
npm run preview            # http://localhost:4173
```

## Pantallas
- `/login`                       Inicio de sesión
- `/agenda`                      Mis asignaciones (Hoy / Esta semana / Completados)
- `/servicio/:id`                Progreso del servicio y notas
- `/servicio/:id/evidencias`     Evidencia fotográfica
- `/servicio/:id/finalizado`     Servicio completado

## Archivos clave
- `src/index.css`  CSS original exportado de Figma (sin cambios)
- `src/app.css`    Ajustes responsive, legibilidad y componentes nuevos
- `src/sync.js`    Cola offline, subida de fotos y sincronización
