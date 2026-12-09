# Balanz

> **Las cuentas claras, sin complicaciones.**

Aplicación web privada, mobile-first, para registrar gastos, deudas y abonos entre amigos, compañeros y pequeños grupos. No procesa dinero ni realiza transferencias reales.

## Documentación principal

- Documento maestro del proyecto: [Balanz_Documento_Maestro_v2_Local_Neon_Vercel.md](./Balanz_Documento_Maestro_v2_Local_Neon_Vercel.md)
- Contratos de API (Fases 1–5): [docs/architecture/api-contracts.md](./docs/architecture/api-contracts.md)
- Arquitectura de seguridad: [docs/architecture/security.md](./docs/architecture/security.md)
- Registro de decisiones arquitectónicas: [docs/decisions/ADR-001-stack-and-auth-foundation.md](./docs/decisions/ADR-001-stack-and-auth-foundation.md)
- Infraestructura local, Vercel Hobby y Neon Free: [infra/README.md](./infra/README.md)

## Stack tecnológico (costo USD 0 en MVP)

- **Frontend:** Angular 21 + Signals + Tailwind CSS (Vercel Hobby)
- **Backend:** Python + FastAPI + SQLAlchemy 2.x + Alembic (Uvicorn en local, Vercel Python Functions en despliegue)
- **Base de datos:** PostgreSQL local en Docker Compose (desarrollo) y Neon PostgreSQL Free (entornos remotos)
- **Topología:** Same-origin en Vercel (Angular SPA + `/api/*` bajo el mismo dominio) y `proxy.conf.json` en Angular para paridad local

## Estructura del repositorio

```text
balanz/
├── api/               # Entrypoint Python para Vercel Functions (/api/*)
├── frontend/          # SPA Angular 21 + Tailwind CSS + proxy.conf.json
├── backend/           # API FastAPI + SQLAlchemy 2.x + Alembic + pytest
├── infra/
│   └── docker/        # Docker Compose para PostgreSQL 16 local
├── docs/
│   └── decisions/     # ADRs
├── requirements.txt   # Dependencias de runtime para Vercel Python
├── vercel.json        # Configuración same-origin (Angular + /api/*)
├── .vercelignore
├── .env.example
├── .gitignore
└── Balanz_Documento_Maestro_v2_Local_Neon_Vercel.md
```

## Flujo de ramas Git

- `main`: versión estable (solo vía Pull Request desde `develop`).
- `develop`: rama de integración (solo vía Pull Request desde `feat/*`).
- `feat/<nombre>`: ramas de trabajo incremental creadas desde `develop`.

## Levantar PostgreSQL local

```powershell
Copy-Item .env.example .env
docker compose --env-file .env -f infra/docker/docker-compose.yml up -d
docker compose --env-file .env -f infra/docker/docker-compose.yml ps
```

Más detalles en [infra/README.md](./infra/README.md).

## Ejecutar el backend local (FastAPI + Alembic)

```powershell
# Crear entorno virtual e instalar dependencias (primera vez)
python -m venv backend/.venv
backend\.venv\Scripts\python.exe -m pip install -e "backend[dev]"

# Aplicar migraciones contra PostgreSQL local
Set-Location backend
.\.venv\Scripts\alembic.exe upgrade head

# Crear el primer administrador (comando idempotente; solicita contraseña si no se pasa)
.\.venv\Scripts\python.exe -m app.cli create-admin --email admin@balanz.local --username admin --display-name "Administrador"

# Levantar servidor local Uvicorn
.\.venv\Scripts\uvicorn.exe app.main:app --reload --host 127.0.0.1 --port 8000

# Ejecutar pruebas y linter
.\.venv\Scripts\pytest.exe -v
.\.venv\Scripts\ruff.exe check app migrations tests
```

## Ejecutar el frontend local (Angular 21 + Tailwind CSS)

```powershell
# Instalar dependencias (primera vez)
Set-Location frontend
npm install

# Levantar servidor de desarrollo (redirige /api/* a http://127.0.0.1:8000 vía proxy.conf.json)
npm start

# Compilar bundle de producción
npm run build

# Ejecutar pruebas unitarias (Vitest)
npm test -- --watch=false
```

## Estado actual

- **Fase 0 — Preparación y entorno local:** completada y validada en local y en Vercel Hobby (mergeada en `develop`).
- **Fase 1 — Fundamentos y seguridad:** completada, conectada a Neon Free y mergeada en `develop`.
- **Fase 2 — Gastos individuales:** completada, validada en Vercel + Neon y mergeada en `develop`.
- **Fase 3 — Pagos y doble confirmación (MVP):** completada, validada en Vercel + Neon y mergeada en `develop` y `main`.
- **Fase 4 — Salidas grupales (V1):** completada y mergeada en `develop`.
- **Fase 5 — Estadísticas, pulido y cuadre bilateral de cuentas:** implementación completada en `feat/phase-5-stats-and-polish`, incluyendo estadísticas personales (`/stats`), filtros quién me debe / a quién debo, paleta de colores por variables CSS (`frontend/src/styles.css`) con modo claro/oscuro y modo privacidad de saldos (`USD ****.**`), mejora de factura total en salidas grupales y **cuadre bilateral de cuentas** (`/offsets`, migración Alembic `0004_account_offsets`); lista para aplicar `alembic upgrade head` en Neon Free, validar en Vercel Preview y abrir PR hacia `develop`.
