# Infraestructura y despliegue de Balanz

Esta guía explica cómo operar **Balanz** en desarrollo local (PostgreSQL con Docker Compose) y en entornos remotos (**Vercel** + **Neon PostgreSQL**) manteniendo una arquitectura *same-origin* de costo cero.

---

## 1. Desarrollo local — PostgreSQL con Docker Compose

PostgreSQL 16 corre en un contenedor (`postgres:16-alpine`) con volumen persistente (`balanz_pgdata`), *healthcheck* automático y puerto expuesto únicamente en `127.0.0.1`. Así el desarrollo diario y las pruebas `pytest` no consumen recursos de la base remota.

### Requisitos previos
1. **Docker Desktop** en ejecución.
2. Archivo `.env` en la raíz del repositorio (copiado desde `.env.example`).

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

# Detener conservando los datos
docker compose --env-file .env -f infra/docker/docker-compose.yml down

# Reiniciar borrando todos los datos locales (uso destructivo solo en local)
docker compose --env-file .env -f infra/docker/docker-compose.yml down -v
```

> Si el puerto `5432` ya está ocupado en tu equipo, ajusta `POSTGRES_PORT` y el puerto en `DATABASE_URL` / `DATABASE_DIRECT_URL` dentro de tu `.env` local.

---

## 2. Arquitectura remota (Vercel + Neon PostgreSQL)

Un único proyecto en **Vercel** sirve tanto la SPA Angular (`/`) como la API FastAPI (`/api/*`) bajo el mismo dominio (*same-origin*), lo que permite usar cookies de sesión `HttpOnly` sin problemas de CORS ni cookies de terceros.

Archivos clave:
- [vercel.json](../vercel.json): construye Angular en `frontend/dist/balanz-frontend/browser`, empaqueta `backend/app/**` para `api/index.py` y reescribe `/api/(.*)` hacia FastAPI y el resto hacia `/index.html`.
- [api/index.py](../api/index.py): entrypoint mínimo de Vercel Python que expone la aplicación FastAPI.
- [requirements.txt](../requirements.txt): dependencias Python de runtime para Vercel (mantener sincronizado con [backend/pyproject.toml](../backend/pyproject.toml)).
- [.vercelignore](../.vercelignore): excluye entornos virtuales y archivos locales del paquete de despliegue.

---

## 3. Separación de entornos

| Entorno | Base de datos | Variables críticas | Notas |
| --- | --- | --- | --- |
| `local` | Docker PostgreSQL (`127.0.0.1:5432`) | `APP_ENV=local`, `COOKIE_SECURE=false` | Desarrollo diario y pruebas automáticas. |
| `preview` | Rama o BD aislada en **Neon** | `APP_ENV=preview`, `DATABASE_URL` (pooled), `COOKIE_SECURE=true`, `APP_SECRET_KEY` | Validación previa en ramas y PRs sin tocar Producción. |
| `production` | Rama principal en **Neon** | `APP_ENV=production`, `DATABASE_URL` (pooled), `COOKIE_SECURE=true`, `APP_SECRET_KEY` | Desactiva `/api/docs` y `/api/openapi.json` automáticamente. |

---

## 4. Configuración y despliegue en Vercel + Neon

1. **Importar el proyecto en Vercel:**
   - Selecciona el repositorio con **Root Directory** en la raíz (`.`) y **Framework Preset** en `Other` para que utilice `vercel.json`.
2. **Obtener cadenas de conexión en Neon:**
   - **Pooled connection string** (con `-pooler` y `sslmode=require`): configúrala como `DATABASE_URL` en Vercel (el backend usa `NullPool` en modo serverless).
   - **Direct connection string** (sin `-pooler`, con `sslmode=require`): úsala únicamente desde tu terminal local para aplicar migraciones Alembic y crear el administrador inicial.
3. **Configurar variables de entorno en Vercel** (por separado para **Preview** y **Production**):
   - `APP_ENV` (`preview` o `production`)
   - `DATABASE_URL` (cadena *pooled* correspondiente)
   - `COOKIE_SECURE=true`
   - `COOKIE_SAMESITE=lax`
   - `SESSION_COOKIE_NAME=balanz_session`
   - `SESSION_TTL_HOURS=168`
   - `APP_SECRET_KEY` (clave aleatoria única por entorno)
4. **Aplicar migraciones Alembic en Neon** (cada vez que se agreguen nuevas migraciones):
   ```powershell
   Set-Location backend
   $env:DATABASE_DIRECT_URL = "postgresql://USER:PASS@EP-HOST.neon.tech/neondb?sslmode=require"
   .\.venv\Scripts\alembic.exe upgrade head
   ```
5. **Crear el primer administrador en Neon (solo la primera vez):**
   ```powershell
   $env:DATABASE_URL = $env:DATABASE_DIRECT_URL
   .\.venv\Scripts\python.exe -m app.cli create-admin --email admin@tudominio.com --username admin --display-name "Administrador"
   Remove-Item Env:DATABASE_DIRECT_URL, Env:DATABASE_URL
   ```
6. **Verificación posterior al despliegue:**
   - `GET /api/health` responde `200 OK` con `"status": "ok"` y `"database": "ok"`.
   - Inicio de sesión en `/login` con correo o `@usuario`, persistencia tras recargar la página y acceso a las secciones según rol.
