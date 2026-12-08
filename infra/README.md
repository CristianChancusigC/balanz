# Infraestructura de Balanz

## Desarrollo local — PostgreSQL con Docker Compose

PostgreSQL corre en un contenedor Docker (`postgres:16-alpine`) con volumen persistente (`balanz_pgdata`), healthcheck automático y puerto expuesto únicamente en `127.0.0.1`. Esto permite desarrollar y correr pruebas sin consumir cuota de Neon Free.

### Requisitos previos
1. Docker Desktop en ejecución.
2. Archivo `.env` en la raíz del proyecto (copiado desde `.env.example`).

### Comandos principales (desde la raíz del repositorio)

```powershell
# Levantar PostgreSQL en segundo plano
docker compose --env-file .env -f infra/docker/docker-compose.yml up -d

# Verificar estado y healthcheck
docker compose --env-file .env -f infra/docker/docker-compose.yml ps

# Probar conexión con psql dentro del contenedor
docker compose --env-file .env -f infra/docker/docker-compose.yml exec postgres psql -U balanz -d balanz_dev -c "SELECT version(), current_database(), current_user;"

# Ver logs
docker compose --env-file .env -f infra/docker/docker-compose.yml logs -f postgres

# Detener (conservando los datos en el volumen)
docker compose --env-file .env -f infra/docker/docker-compose.yml down

# Reiniciar borrando todos los datos locales (uso destructivo solo en local)
docker compose --env-file .env -f infra/docker/docker-compose.yml down -v
```

> Si el puerto `5432` está ocupado por otro PostgreSQL local, cambia `POSTGRES_PORT` y el puerto en `DATABASE_URL` / `DATABASE_DIRECT_URL` dentro de tu `.env` local.

## Despliegue remoto (Vercel Hobby + Neon Free)

### Arquitectura same-origin en Vercel
- Un único proyecto en **Vercel Hobby** sirve la SPA Angular (`/`) y la API FastAPI (`/api/*`) bajo el mismo dominio.
- [vercel.json](../vercel.json):
  - `installCommand`: `cd frontend && npm ci`
  - `buildCommand`: `cd frontend && npm run build`
  - `outputDirectory`: `frontend/dist/balanz-frontend/browser`
  - `functions["api/index.py"].includeFiles`: `backend/app/**` (evita empaquetar `.venv`, pruebas y migraciones en la función serverless)
  - `rewrites`: `/api/(.*)` → `/api/index.py` y fallback SPA `/((?!api/).*)` → `/index.html`
- [api/index.py](../api/index.py): entrypoint mínimo del runtime Python de Vercel que expone la instancia `app` de `backend/app/main.py`.
- [requirements.txt](../requirements.txt): dependencias mínimas de runtime para Vercel Python Functions (mantener sincronizado con [backend/pyproject.toml](../backend/pyproject.toml)).
- [.vercelignore](../.vercelignore): excluye artefactos locales y entornos virtuales del upload a Vercel.

### Cómo validar el despliegue mínimo de Fase 0 (Vercel Hobby — costo USD 0)
1. En el dashboard de Vercel, importa el repositorio GitHub `balanz` con **Root Directory** en la raíz (`.`) y **Framework Preset** en `Other` (para que respete `vercel.json`).
2. Despliega una rama **Preview** (por ejemplo `feat/phase-0-setup` o `develop`).
3. Verifica en el dominio generado por Vercel (`https://<tu-preview>.vercel.app`):
   - `GET /` carga la interfaz de diagnóstico de **Balanz** con estilos Tailwind.
   - `GET /api/health` responde JSON desde FastAPI con `"service": "balanz"` y `"environment": "preview"`:
     - **Antes de conectar Neon (Fase 0):** devuelve `503` con `"status": "degraded"`, `"database": "error"`, y la UI muestra **API activa · BD pendiente** (confirma que la SPA y la función Python FastAPI corren same-origin).
     - **Tras configurar `DATABASE_URL` con Neon Free (Fase 1):** devuelve `200 OK` con `"status": "ok"`, `"database": "ok"`, y la UI muestra **Conectado**.
