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
   - `GET /api/health` responde JSON desde FastAPI con `"service": "balanz"` y `"environment": "preview"`.

### Separación de entornos (`local`, `preview`, `production`) y conexión a Neon Free (Fase 1)

| Entorno | Base de datos | Variables críticas | Notas |
|---|---|---|---|
| `local` | Docker PostgreSQL (`127.0.0.1:5432`) | `APP_ENV=local`, `COOKIE_SECURE=false` | Desarrollo diario y pruebas `pytest` sin consumir cuota de Neon. |
| `preview` | Rama/BD aislada en **Neon Free** | `APP_ENV=preview`, `DATABASE_URL` (pooled), `COOKIE_SECURE=true`, `APP_SECRET_KEY` | Nunca apuntar Preview a la base de datos de Producción. |
| `production` | Rama `main` en **Neon Free** | `APP_ENV=production`, `DATABASE_URL` (pooled), `COOKIE_SECURE=true`, `APP_SECRET_KEY` | Desactiva `/api/docs` y `/api/openapi.json` automáticamente. |

#### Pasos para conectar Neon Free (costo USD 0)
1. Crea el proyecto en [Neon](https://neon.com) dentro del plan **Free** (y, si deseas aislar `preview`, crea una rama separada en Neon para Preview).
2. Obtén ambas cadenas de conexión desde el panel de Neon:
   - **Pooled connection string** (incluye `-pooler` y `sslmode=require`): configúrala como `DATABASE_URL` en Vercel (para `NullPool` en funciones serverless).
   - **Direct connection string** (sin `-pooler`, con `sslmode=require`): úsala puntualmente desde tu terminal local para correr migraciones Alembic y el bootstrap inicial (nunca la commitees al repo).
3. En Vercel → **Settings → Environment Variables**, configura por separado para **Preview** y **Production**:
   - `APP_ENV` (`preview` o `production`)
   - `DATABASE_URL` (cadena pooled de Neon correspondiente)
   - `COOKIE_SECURE=true`
   - `COOKIE_SAMESITE=lax`
   - `SESSION_COOKIE_NAME=balanz_session`
   - `SESSION_TTL_HOURS=168`
   - `APP_SECRET_KEY` (valor aleatorio único por entorno)
4. Aplica migraciones Alembic contra Neon desde `backend/` (pasando `DATABASE_DIRECT_URL` solo en la sesión actual de PowerShell):
   ```powershell
   Set-Location backend
   $env:DATABASE_DIRECT_URL = "postgresql://USER:PASS@EP-HOST.neon.tech/neondb?sslmode=require"
   .\.venv\Scripts\alembic.exe upgrade head
   ```
5. Crea el primer administrador en Neon (el comando solicita la contraseña de forma oculta y es idempotente):
   ```powershell
   $env:DATABASE_URL = $env:DATABASE_DIRECT_URL
   .\.venv\Scripts\python.exe -m app.cli create-admin --email admin@tudominio.com --username admin --display-name "Cristian"
   Remove-Item Env:DATABASE_DIRECT_URL, Env:DATABASE_URL
   ```
6. Despliega en Vercel y ejecuta pruebas de humo:
   - `GET /api/health` responde `200 OK` con `"database": "ok"`.
   - Login en `/login` con `email` o `username`, recarga de página manteniendo sesión, acceso a `/admin/users` para `admin`, denegación (`403`) para `member` y cierre de sesión efectivo.
