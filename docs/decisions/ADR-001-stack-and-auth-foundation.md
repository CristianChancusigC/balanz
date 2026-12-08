# ADR-001: Stack tecnológico, topología same-origin y base de autenticación

- **Estado:** Aceptado
- **Fecha:** 2026-12-07
- **Referencia:** [Balanz_Documento_Maestro_v2_Local_Neon_Vercel.md](../../Balanz_Documento_Maestro_v2_Local_Neon_Vercel.md)

## Contexto

Balanz es una aplicación web privada y mobile-first que debe operar con costo USD 0 durante el desarrollo y el MVP usando Angular 21, FastAPI, PostgreSQL (local con Docker y remoto con Neon Free) y Vercel Hobby.

Se requiere tomar decisiones tempranas que afectan directamente la seguridad de sesiones en navegadores móviles, la paridad local/producción y la evolución del esquema de base de datos.

## Decisiones

1. **Topología same-origin en Vercel**
   - El frontend Angular y la API FastAPI (`/api/*`) se sirven bajo el mismo dominio en Vercel.
   - En desarrollo local, Angular utiliza `proxy.conf.json` para redirigir `/api/*` a FastAPI (`http://localhost:8000`) manteniendo paridad con producción.
   - *Motivo:* evita restricciones cross-site de cookies en navegadores móviles (como Safari/iOS ITP), simplifica CORS y permite usar `SameSite=Lax`.
   - *Validación:* debe probarse con un despliegue mínimo antes de cerrar la Fase 0.

2. **Sesiones opacas persistidas en PostgreSQL**
   - Las sesiones se persisten en la tabla `sessions` almacenando **únicamente el hash** del token opaco (nunca en texto plano).
   - La cookie de sesión se emite con `HttpOnly`, `SameSite=Lax` y `Secure` en producción.
   - *Motivo:* revocación inmediata al cerrar sesión o desactivar cuentas desde administración, menor complejidad operativa en serverless y cero almacenamiento de secretos en `localStorage`.

3. **Identificador de inicio de sesión**
   - El login acepta un único campo `identifier` que admite `email` o `username`, normalizado en minúsculas y sin espacios en el backend (`strip().lower()`).
   - Contraseñas almacenadas exclusivamente con Argon2id en `profiles.password_hash`.

4. **Migraciones incrementales en Alembic**
   - **Fase 1:** únicamente `profiles` y `sessions`.
   - **Fase 2:** tablas financieras (`guests`, `expenses`, `expense_participants`, `debts`, `payments`) una vez confirmadas las decisiones de negocio pendientes de la Sección 17.2 del documento maestro.

## Consecuencias

- La Fase 0 debe validar el enrutamiento same-origin de Angular + FastAPI en Vercel antes de desarrollar funcionalidades.
- Toda consulta a `sessions` y `profiles` debe considerar el uso de connection pooling en Neon (`NullPool` en funciones serverless).
- Los entornos `local`, `preview` y `production` mantienen variables de entorno separadas y fuera de Git.
