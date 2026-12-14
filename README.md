# Balanz

> **Las cuentas claras, sin complicaciones.**

**Balanz** es una aplicación web privada, *mobile-first*, pensada para registrar gastos compartidos, deudas, abonos y compensaciones entre amigos, compañeros de trabajo y pequeños grupos. No procesa dinero ni realiza transferencias bancarias reales: funciona como un registro transparente, trazable y auditable con doble confirmación.

---

## Funcionalidades principales

- **Gastos individuales y salidas grupales:** registra gastos entre dos personas o cuentas de grupo (reparto equitativo, montos personalizados o porcentajes) con vista previa y cálculo automático de transferencias mínimas.
- **Pagos y abonos con doble confirmación:** soporta pagos parciales o totales; el deudor registra el abono y el acreedor lo confirma o rechaza antes de descontar el saldo.
- **Cuadre bilateral de cuentas:** cuando dos personas se deben dinero mutuamente, propone una compensación automática (FIFO) con trazabilidad clara de qué deudas quedan cubiertas y doble confirmación.
- **Invitados sin cuenta (vinculables):** permite incluir personas que aún no tienen usuario y, cuando se les cree una cuenta, vincularlas transfiriendo todo su historial previo.
- **Gastos recurrentes:** plantillas reutilizables (semanales, quincenales, mensuales o personalizadas) que generan borradores revisables sin crear deudas automáticamente.
- **Calculadora privada:** herramienta local para simular repartos y liquidaciones rápidas sin afectar las deudas reales ni enviar datos al servidor.
- **Panel personal y estadísticas:** resumen de cuánto te deben, cuánto debes, balance neto por persona, historial paginado con filtros y estadísticas mensuales diferenciando lo que pagaste frente a tu consumo real.
- **Preferencias de usuario:** cambio entre **modo claro y modo oscuro** (basado en variables CSS), botón de **privacidad de saldos** (oculta los totales como `USD ****.**`) y edición de nombre visible, `@usuario` y contraseña.

---

## Roles y control de acceso

Balanz es un sistema privado sin autorregistro público, organizado en tres roles jerárquicos:

| Rol | Etiqueta en la app | Capacidades principales |
| --- | --- | --- |
| `admin` | **Administrador** | Control total: crear, editar (nombre, `@usuario`, correo, rol), restablecer contraseñas, desactivar/reactivar cuentas, eliminar cuentas sin historial y vincular invitados. |
| `manager` | **Gestor** | Puede ver el listado de usuarios, crear cuentas `member`, restablecer contraseñas de `member` y listar/vincular invitados (nunca sobre cuentas `admin`). No puede editar cuentas, cambiar roles, desactivar ni eliminar. |
| `member` | **Miembro** | Uso completo de gastos, deudas, pagos, salidas, cuadres, recurrentes, calculadora y edición de su propio perfil. |

---

## Stack tecnológico

- **Frontend:** Angular 21 (componentes standalone + Signals) + Tailwind CSS v4 + Vitest.
- **Backend:** Python 3.13 + FastAPI + SQLAlchemy 2.x + Alembic + Argon2id + Pytest.
- **Base de datos:** PostgreSQL 16 (Docker Compose en local y Neon PostgreSQL en remoto).
- **Despliegue:** Vercel (topología *same-origin*: SPA Angular en `/` y API Python en `/api/*` bajo el mismo dominio).
- **Seguridad:** sesiones con cookie opaca `HttpOnly` (`SameSite=Lax`, `Secure` en entornos remotos), validación CSRF *same-origin*, limitación de intentos en login y aislamiento estricto de datos por participante.

---

## Estructura del repositorio

```text
balanz/
├── api/               # Entrypoint Python para Vercel Functions (/api/*)
├── backend/           # API FastAPI, modelos SQLAlchemy, migraciones Alembic y pruebas
├── frontend/          # SPA Angular 21, estilos Tailwind, iconos y pruebas Vitest
├── infra/             # Docker Compose para PostgreSQL local y guías de despliegue
├── docs/              # Contratos de API, arquitectura de seguridad y ADRs
├── requirements.txt   # Dependencias Python de producción para Vercel
├── vercel.json        # Enrutamiento same-origin (Angular + /api/*)
└── .env.example       # Plantilla de variables de entorno locales
```

---

## Puesta en marcha en local

### Requisitos previos
- **Docker Desktop** (para PostgreSQL 16 local)
- **Python 3.13+**
- **Node.js 20+** y **npm**

### 1. Configurar variables y levantar PostgreSQL
```powershell
Copy-Item .env.example .env
docker compose --env-file .env -f infra/docker/docker-compose.yml up -d
```

### 2. Preparar y ejecutar el backend
```powershell
python -m venv backend/.venv
backend\.venv\Scripts\python.exe -m pip install -e "backend[dev]"

Set-Location backend
.\.venv\Scripts\alembic.exe upgrade head

# Crear el primer administrador (comando idempotente; solicita contraseña de forma oculta)
.\.venv\Scripts\python.exe -m app.cli create-admin --email admin@balanz.local --username admin --display-name "Administrador"

# Iniciar API en http://127.0.0.1:8000
.\.venv\Scripts\uvicorn.exe app.main:app --reload --host 127.0.0.1 --port 8000
```

### 3. Preparar y ejecutar el frontend
En otra terminal:
```powershell
Set-Location frontend
npm install
npm start
```

Abre `http://localhost:4200` en tu navegador. El servidor de desarrollo redirige automáticamente `/api/*` al backend local mediante `frontend/proxy.conf.json`.

---

## Pruebas y calidad de código

```powershell
# Backend (desde backend/)
.\.venv\Scripts\ruff.exe check app migrations tests
.\.venv\Scripts\pytest.exe -v

# Frontend (desde frontend/)
npm run build
npm test -- --watch=false
```

---

## Documentación adicional

- [Backend — arquitectura, módulos y CLI](./backend/README.md)
- [Frontend — vistas, temas y comandos](./frontend/README.md)
- [Infraestructura — Docker local, Neon y Vercel](./infra/README.md)
- [Contratos de API](./docs/architecture/api-contracts.md)
- [Arquitectura de seguridad](./docs/architecture/security.md)
- [Decisiones de arquitectura (ADR-001)](./docs/decisions/ADR-001-stack-and-auth-foundation.md)
