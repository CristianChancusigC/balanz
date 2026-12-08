# Arquitectura de seguridad — Balanz (Fases 1–5)

## 1. Principios aplicados

- **Autorización exclusivamente en servidor:** FastAPI verifica sesión, estado activo (`is_active`) y rol (`admin`/`member`) en cada endpoint protegido. Los guards de Angular son únicamente UX.
- **Sin registro público:** las cuentas son creadas únicamente por administradores o mediante el CLI de bootstrap (`python -m app.cli create-admin`).
- **Sin tokens en `localStorage`:** el frontend nunca almacena sesiones, secretos ni datos financieros en almacenamiento web accesible a JavaScript (únicamente preferencias visuales no sensibles: `balanz_theme` y `balanz_hide_balances`).
- **Aislamiento de base de datos:** solo FastAPI se conecta a PostgreSQL/Neon mediante credenciales privadas en variables de entorno.

## 2. Almacenamiento de contraseñas

- Hashing con **Argon2id** (`argon2-cffi`, `Type.ID`).
- Política mínima: entre 8 y 128 caracteres (el límite superior evita ataques de denegación de servicio sobre el algoritmo de hash).
- Verificación dummy en login cuando el identificador no existe para reducir diferencias de tiempo entre cuentas existentes e inexistentes.
- Rehash transparente en login si los parámetros recomendados de Argon2id cambian.
- `password_hash` nunca se expone en ningún schema Pydantic de salida.

## 3. Sesiones opacas y cookies

- Token generado con `secrets.token_urlsafe(32)` (256 bits de entropía).
- En `sessions.token_hash` se persiste **únicamente el hash SHA-256** del token; nunca el token en texto plano.
- Cookie emitida por FastAPI:
  - `HttpOnly=True`
  - `SameSite=Lax`
  - `Secure=True` automáticamente en `preview` y `production` (`cookie_secure_effective`)
  - `Path=/`
- **Revocación inmediata:**
  - `POST /api/auth/logout` marca `revoked_at` en la sesión actual.
  - `POST /api/auth/change-password` revoca en la misma transacción el resto de sesiones del usuario.
  - `PATCH /api/admin/users/{id}` con `is_active=false` y `POST /api/admin/users/{id}/reset-password` revocan en la misma transacción todas las sesiones activas del usuario.
  - Cada consulta autenticada verifica además `profile.is_active = true`, `revoked_at IS NULL` y `expires_at > now()`.

## 4. Protección CSRF (same-origin)

- Balanz opera **same-origin** en Vercel (`/` Angular + `/api/*` FastAPI) y mediante `proxy.conf.json` en local.
- Además de `SameSite=Lax`, la dependencia `verify_same_origin` (`backend/app/core/csrf.py`) valida en toda mutación (`POST`, `PUT`, `PATCH`, `DELETE`):
  - Rechaza `Sec-Fetch-Site: cross-site` con `403`.
  - Verifica que el host de `Origin` (o `Referer` si `Origin` no viene) coincida con el host de la solicitud (`Host` / `X-Forwarded-Host`).

## 5. Limitación de intentos de login

- `LoginRateLimiter` (`backend/app/modules/auth/rate_limit.py`) aplica ventana deslizante de 5 minutos:
  - Máximo 5 intentos fallidos por `(client_ip, normalized_identifier)`.
  - Máximo 20 intentos fallidos por `client_ip`.
- Al superar el umbral responde `429 Too Many Requests`.
- Un inicio de sesión exitoso limpia el contador de `(client_ip, normalized_identifier)`.
- Respuesta genérica `"Credenciales inválidas"` (`401`) ante usuario inexistente, contraseña incorrecta o cuenta desactivada.

## 6. Superficie reducida en producción

- Cuando `effective_env == "production"`, FastAPI desactiva `/api/docs` y `/api/openapi.json`.
- En entornos serverless (`VERCEL=1`, `preview`, `production`), SQLAlchemy utiliza `NullPool` para evitar agotar conexiones en Neon Free.
- Los archivos `.env` locales permanecen ignorados por `.gitignore` y `.vercelignore`.

## 7. Aislamiento financiero y estadísticas (Revisión Fase 5)

- `GET /api/dashboard`, `GET /api/debts*`, `GET /api/history`, `GET /api/expenses/group*` y `GET /api/stats` filtran obligatoriamente por el `current_user.id` autenticado (incluyendo participaciones heredadas tras vinculación manual de invitados vía `guests.linked_user_id`).
- Ningún endpoint revela balances, historial ni estadísticas de terceros; las consultas por ID ajeno responden `404 Not Found`.
- Los gastos en estado `cancelled` quedan excluidos de los totales de gasto personal (`total_personal_share`), desembolso (`total_paid_amount`) y saldos pendientes.
- Las mutaciones financieras (`expenses`, `debts/*/payments`, `payments/*/confirm|reject`, `guests`) exigen cookie `HttpOnly` activa y verificación CSRF same-origin (`verify_same_origin`).
