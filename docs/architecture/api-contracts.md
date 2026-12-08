# Contratos de API — Balanz (Fase 1)

Todos los endpoints se exponen bajo `/api/*` en la misma origin que la SPA Angular (`proxy.conf.json` en local, `vercel.json` en Vercel).

## Convenciones generales

- **Formato:** `application/json` (UTF-8).
- **Autenticación:** cookie opaca `HttpOnly` (`balanz_session`), `SameSite=Lax`, `Secure` en `preview`/`production`.
- **Protección CSRF:** las mutaciones (`POST`, `PUT`, `PATCH`, `DELETE`) validan `Sec-Fetch-Site`, `Origin` y `Referer` same-origin; las solicitudes cross-site responden `403 Forbidden`.
- **Privacidad de credenciales:** `password_hash` nunca se serializa en ninguna respuesta.

---

## Salud

### `GET /api/health`
Comprueba conectividad real con PostgreSQL (`SELECT 1`). No requiere sesión.

- **200 OK:**
  ```json
  {
    "status": "ok",
    "service": "balanz",
    "environment": "local",
    "database": "ok"
  }
  ```
- **503 Service Unavailable:**
  ```json
  {
    "status": "degraded",
    "service": "balanz",
    "environment": "preview",
    "database": "error"
  }
  ```

---

## Autenticación (`/api/auth`)

### Modelo `UserPublicResponse`
```json
{
  "id": "uuid",
  "email": "usuario@correo.com",
  "username": "usuario",
  "display_name": "Nombre Visible",
  "role": "member",
  "is_active": true,
  "created_at": "2026-12-08T18:00:00Z"
}
```

### `POST /api/auth/login`
Inicia sesión con `email` o `username` (normalizado en minúsculas y sin espacios en el backend).

- **Body:**
  ```json
  {
    "identifier": "usuario@correo.com",
    "password": "********"
  }
  ```
- **200 OK:** devuelve `UserPublicResponse` y emite `Set-Cookie: balanz_session=<token>; HttpOnly; SameSite=Lax; Path=/`.
- **401 Unauthorized:** `{"detail": "Credenciales inválidas"}` (mensaje genérico para usuario inexistente, contraseña incorrecta o cuenta inactiva).
- **429 Too Many Requests:** `{"detail": "Demasiados intentos fallidos. Intenta de nuevo más tarde."}`.
- **403 Forbidden:** rechazo por política de origen (CSRF).

### `POST /api/auth/logout`
Revoca la sesión actual en PostgreSQL y elimina la cookie de sesión.

- **200 OK:** `{"detail": "Sesión cerrada"}`.

### `GET /api/auth/me`
Devuelve el perfil del usuario autenticado. Requiere sesión válida, no revocada, no expirada y `is_active = true`.

- **200 OK:** `UserPublicResponse`.
- **401 Unauthorized:** sin cookie o sesión inválida/expirada/revocada.

### `POST /api/auth/change-password`
Actualiza la contraseña del usuario autenticado (Argon2id) y revoca todas sus demás sesiones activas en la misma transacción.

- **Body:**
  ```json
  {
    "current_password": "********",
    "new_password": "********"
  }
  ```
- **200 OK:** `{"detail": "Contraseña actualizada"}`.
- **400 Bad Request:** contraseña actual incorrecta o reutilización de la misma contraseña.
- **401 Unauthorized:** sin sesión válida.
- **422 Unprocessable Entity:** nueva contraseña menor a 8 caracteres o mayor a 128.

---

## Administración de usuarios (`/api/admin/users`)

Todos los endpoints requieren sesión válida con `role = "admin"`.
- Sin sesión → `401 Unauthorized`.
- Sesión con `role = "member"` → `403 Forbidden`.

### `GET /api/admin/users`
Lista cuentas registradas ordenadas por fecha de creación descendente.

- **Query params opcionales:**
  - `is_active`: `true | false`
  - `search`: texto libre sobre `display_name`, `username` o `email` (máx. 120 caracteres)
- **200 OK:**
  ```json
  {
    "items": [ /* UserPublicResponse[] */ ],
    "total": 1
  }
  ```

### `POST /api/admin/users`
Crea una nueva cuenta administrada.

- **Body:**
  ```json
  {
    "email": "david@correo.com",
    "username": "david.perez",
    "display_name": "David Pérez",
    "password": "TempPassword123!",
    "role": "member"
  }
  ```
- **201 Created:** `UserPublicResponse`.
- **409 Conflict:** email o username ya existente.
- **422 Unprocessable Entity:** formato de email/username o longitud de contraseña inválidos.

### `PATCH /api/admin/users/{user_id}`
Actualiza `display_name`, `role` o `is_active`. Al pasar `is_active` a `false`, revoca inmediatamente todas las sesiones activas de ese usuario en la misma transacción.

- **Body (todos los campos opcionales):**
  ```json
  {
    "display_name": "Nuevo Nombre",
    "role": "member",
    "is_active": false
  }
  ```
- **200 OK:** `UserPublicResponse`.
- **400 Bad Request:** intento del administrador de cambiar su propio rol o desactivar su propia cuenta.
- **404 Not Found:** usuario inexistente.

### `POST /api/admin/users/{user_id}/reset-password`
Restablece la contraseña de un usuario y revoca inmediatamente todas sus sesiones activas.

- **Body:**
  ```json
  {
    "new_password": "NewTempPassword123!"
  }
  ```
- **200 OK:** `{"detail": "Contraseña restablecida y sesiones anteriores revocadas"}`.
- **404 Not Found:** usuario inexistente.
- **422 Unprocessable Entity:** contraseña menor a 8 caracteres.
