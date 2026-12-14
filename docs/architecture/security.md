# Arquitectura de seguridad — Balanz

Este documento describe los controles de autenticación, autorización, integridad y privacidad aplicados en **Balanz**.

---

## 1. Principios generales

- **Autorización exclusivamente en servidor:** FastAPI verifica sesión vigente, estado activo (`is_active = true`) y rol (`admin`, `manager` o `member`) en cada endpoint protegido. Los *guards* de Angular son únicamente una capa de experiencia de usuario.
- **Acceso privado sin registro público:** las cuentas se crean únicamente desde el panel de gestión (por `admin` o `manager`) o mediante el comando CLI de arranque (`python -m app.cli create-admin`).
- **Sin tokens en almacenamiento web:** el frontend no guarda sesiones, credenciales ni datos financieros en `localStorage` ni `sessionStorage` (solo preferencias visuales no sensibles: `balanz_theme` y `balanz_hide_balances`).
- **Aislamiento de base de datos:** únicamente FastAPI se conecta a PostgreSQL/Neon utilizando credenciales privadas definidas en variables de entorno.

---

## 2. Jerarquía de roles y protección de cuentas

Balanz implementa tres roles con control de privilegios en el servidor:

- **`admin` (Administrador):** control total del sistema (crear, editar correo/nombre/`@usuario`/rol, restablecer contraseñas, desactivar/reactivar, eliminar cuentas sin historial y vincular invitados). No puede desactivarse, degradar su propio rol ni autoeliminarse.
- **`manager` (Gestor):** puede consultar el listado de usuarios, crear cuentas con rol `member`, restablecer contraseñas únicamente de cuentas `member`, y listar/vincular invitados hacia cuentas que no sean `admin`. Toda operación de edición (`PATCH`), cambio de rol, desactivación, eliminación (`DELETE`) o acción dirigida a un `admin` u otro `manager` se rechaza con `403 Forbidden`.
- **`member` (Miembro):** acceso a sus propios gastos, deudas, pagos, salidas, cuadres, plantillas recurrentes, estadísticas y edición de su propio perfil (`display_name`, `@username` y contraseña; el correo electrónico solo puede modificarlo un `admin`).

### Integridad histórica al eliminar cuentas
- `DELETE /api/admin/users/{id}` (exclusivo de `admin`) verifica previamente que el usuario no participe en `expenses`, `expense_participants`, `payments`, `guests` ni `account_offsets`.
- Si existe cualquier registro asociado, responde `409 Conflict` e impide la eliminación para proteger la auditoría financiera (en ese caso se debe **desactivar** la cuenta).
- Cuando la cuenta no tiene historial, limpia en una misma transacción sus sesiones y plantillas recurrentes privadas antes de eliminar el perfil.

---

## 3. Almacenamiento de contraseñas

- Hashing con **Argon2id** (`argon2-cffi`, `Type.ID`).
- Política de longitud: entre **8 y 128 caracteres** (el límite superior previene denegación de servicio por cómputo excesivo en el hash).
- Verificación *dummy* en login cuando el identificador no existe para reducir diferencias de tiempo entre cuentas válidas e inexistentes.
- *Rehash* transparente al iniciar sesión si cambian los parámetros recomendados de Argon2id.
- `password_hash` nunca se serializa en ninguna respuesta de la API.

---

## 4. Sesiones opacas y cookies

- Token aleatorio generado con `secrets.token_urlsafe(32)` (256 bits de entropía).
- En `sessions.token_hash` se persiste **únicamente el hash SHA-256** del token; nunca el valor en texto plano.
- Cookie emitida por FastAPI (`balanz_session`):
  - `HttpOnly=True`
  - `SameSite=Lax`
  - `Secure=True` automáticamente en `preview` y `production`
  - `Path=/`
- **Revocación inmediata:**
  - `POST /api/auth/logout` marca `revoked_at` en la sesión actual y elimina la cookie.
  - `POST /api/auth/change-password` revoca en la misma transacción todas las demás sesiones activas del usuario.
  - `PATCH /api/admin/users/{id}` con `is_active=false` y `POST /api/admin/users/{id}/reset-password` revocan en la misma transacción todas las sesiones activas de la cuenta afectada.
  - Cada solicitud autenticada valida `profile.is_active = true`, `revoked_at IS NULL` y `expires_at > now()`.

---

## 5. Protección CSRF (*same-origin*)

- Balanz opera bajo topología **same-origin** en Vercel (`/` SPA Angular + `/api/*` API FastAPI) y con `proxy.conf.json` en desarrollo local.
- Además de `SameSite=Lax`, la dependencia `verify_same_origin` (`backend/app/core/csrf.py`) valida en todas las mutaciones (`POST`, `PUT`, `PATCH`, `DELETE`):
  - Rechaza `Sec-Fetch-Site: cross-site` con `403 Forbidden`.
  - Verifica que el host de `Origin` (o `Referer` cuando `Origin` no está presente) coincida con el host de la solicitud (`Host` / `X-Forwarded-Host`).

---

## 6. Limitación de intentos de inicio de sesión

- `LoginRateLimiter` (`backend/app/modules/auth/rate_limit.py`) aplica una ventana deslizante de 5 minutos:
  - Máximo **5 intentos fallidos** por `(client_ip, normalized_identifier)`.
  - Máximo **20 intentos fallidos** por `client_ip`.
- Al superar el límite responde `429 Too Many Requests`.
- Un inicio de sesión exitoso limpia el contador de `(client_ip, normalized_identifier)`.
- Ante usuario inexistente, contraseña incorrecta o cuenta inactiva siempre devuelve el mensaje genérico `"Credenciales inválidas"` (`401`).

---

## 7. Aislamiento financiero y concurrencia

- Todos los endpoints personales (`GET /api/dashboard`, `GET /api/debts*`, `GET /api/history`, `GET /api/expenses/group*`, `GET /api/stats`, `/api/offsets*`, `/api/recurring*`) filtran obligatoriamente por el `current_user.id` autenticado (incluyendo participaciones heredadas tras vincular un invitado vía `guests.linked_user_id`).
- Ningún endpoint revela balances, movimientos, estadísticas ni plantillas de terceros; las consultas por ID ajeno responden `404 Not Found`.
- Los gastos en estado `cancelled` se excluyen de todos los saldos pendientes, totales pagados y consumos personales.
- Las operaciones de abonos y cuadres bilaterales bloquean las filas de `debts` involucradas con `SELECT ... FOR UPDATE` en orden determinista dentro de una transacción para prevenir sobrepagos o carreras por concurrencia.
- La **calculadora privada** ejecuta todos sus cálculos localmente en el navegador y no envía ni almacena datos en el servidor.

---

## 8. Superficie reducida en producción

- En `APP_ENV=production`, FastAPI desactiva automáticamente `/api/docs` y `/api/openapi.json`.
- En entornos serverless (`VERCEL=1`, `preview`, `production`), SQLAlchemy utiliza `NullPool` para no agotar conexiones en Neon.
- Los archivos `.env` locales permanecen excluidos mediante `.gitignore` y `.vercelignore`.
