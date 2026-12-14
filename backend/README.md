# Balanz — Backend

API REST de **Balanz** construida con **Python 3.13**, **FastAPI**, **SQLAlchemy 2.x** (`psycopg` v3) y **Alembic**. Funciona tanto con **Uvicorn** en desarrollo local como en **Vercel Python Functions** mediante `api/index.py`.

---

## Módulos principales

```text
backend/
├── app/
│   ├── core/               # Configuración por entorno, hashing Argon2id y protección CSRF
│   ├── db/                 # Motor SQLAlchemy (pool local / NullPool serverless) y sesión
│   ├── cli.py              # Comandos administrativos (create-admin)
│   ├── main.py             # Fábrica de la app FastAPI y registro de routers
│   └── modules/
│       ├── health/         # GET /api/health (verificación real contra PostgreSQL)
│       ├── auth/           # Login, logout, sesión actual, edición de perfil propio y rate limit
│       ├── users/          # Directorio de usuarios activos y administración (Admin / Gestor)
│       ├── guests/         # Participantes invitados y vinculación manual a cuentas
│       ├── expenses/       # Gastos individuales, salidas grupales y motor de liquidación
│       ├── debts/          # Consulta de deudas y resúmenes de dashboard
│       ├── payments/       # Registro de abonos y flujo de doble confirmación
│       ├── offsets/        # Cuadre bilateral de cuentas (FIFO) con doble confirmación
│       ├── recurring/      # Plantillas privadas de gastos recurrentes
│       └── stats/          # Estadísticas personales y totales por contraparte
├── migrations/             # Migraciones versionadas con Alembic
└── tests/                  # Suite de pruebas de integración y seguridad (pytest)
```

---

## Decisiones clave de diseño y seguridad

- **Precisión monetaria:** todos los importes se manejan con `Decimal` en Python y `NUMERIC(12, 2)` en PostgreSQL (nunca punto flotante binario).
- **Autenticación y sesiones:** contraseñas hasheadas con **Argon2id** (`argon2-cffi`); sesiones opacas en PostgreSQL almacenadas únicamente como hash SHA-256 y entregadas mediante cookie `HttpOnly` (`SameSite=Lax`, `Secure` en entornos remotos).
- **Protección CSRF y aislamiento:** todas las mutaciones (`POST`, `PUT`, `PATCH`, `DELETE`) validan origen *same-origin*; el acceso a gastos, deudas, pagos y cuadres está estrictamente restringido a los participantes involucrados.
- **Jerarquía de roles:** `admin` > `manager` (Gestor) > `member` (Miembro), aplicada siempre en el backend.
- **Integridad histórica:** las cuentas que ya tienen movimientos, deudas, pagos, invitados o cuadres no pueden eliminarse permanentemente (`409 Conflict`); en su lugar deben desactivarse para revocar accesos sin alterar el historial.

---

## Comandos principales

Ejecutar desde la carpeta `backend/` con el entorno virtual activo (o invocando los ejecutables en `.venv\Scripts\`):

```powershell
# Instalar dependencias de desarrollo
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"

# Aplicar migraciones contra PostgreSQL
.\.venv\Scripts\alembic.exe upgrade head

# Ver estado actual de migraciones
.\.venv\Scripts\alembic.exe current

# Crear o verificar el primer administrador (idempotente)
.\.venv\Scripts\python.exe -m app.cli create-admin --email admin@balanz.local --username admin --display-name "Administrador"

# Levantar servidor local con recarga automática
.\.venv\Scripts\uvicorn.exe app.main:app --reload --host 127.0.0.1 --port 8000

# Linter y pruebas
.\.venv\Scripts\ruff.exe check app migrations tests
.\.venv\Scripts\pytest.exe -v
```

Para el detalle de endpoints y códigos de respuesta, consulta [docs/architecture/api-contracts.md](../docs/architecture/api-contracts.md).
