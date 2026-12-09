
# BALANZ — Documento maestro del proyecto

**Versión:** 2.1  
**Fecha:** 8 de diciembre de 2026  
**Estado:** Fases 0–5 integradas en `develop`; V1.1 — Fase 6 completada en `feat/phase-6-v1-1`  
**Propósito del documento:** servir como contexto base para un agente de desarrollo de software.

> **Concepto:** Balanz es una aplicación web privada para registrar gastos y deudas entre amigos, compañeros y pequeños grupos. No procesa dinero ni realiza transferencias: registra quién pagó, quién debe, cuánto falta y qué pagos han sido confirmados.

## 1. Resumen ejecutivo

Balanz nace de una situación cotidiana: durante una salida una persona paga la cuenta y posteriormente hay que recordar cuánto debe cada participante. La aplicación busca eliminar olvidos, cálculos manuales y conversaciones incómodas.

La experiencia debe ser sencilla, amigable y visualmente cuidada, con estética fintech moderna. Su uso principal será desde el navegador de un celular, aunque debe funcionar también en escritorio.

**Principios del producto:**
- Las cuentas deben ser claras y fáciles de consultar.
- Registrar un gasto individual debe tomar muy poco tiempo.
- Una salida grupal debe generar deudas concretas, no quedarse en un cálculo informativo.
- Cada usuario consulta su propia perspectiva de los balances.
- Un pago informado por el deudor no reduce el saldo hasta que el acreedor lo confirma.
- Los participantes sin cuenta pueden incluirse como invitados.
- La calculadora privada no modifica las deudas reales.
- El MVP debe operar con servicios gratuitos y límites controlados.

## 2. Objetivo y público

### Objetivo principal
Ofrecer un registro visual y confiable de gastos, deudas y abonos entre un grupo privado de amigos o compañeros.

### Usuarios
- **Administrador:** crea, activa, desactiva y gestiona cuentas; puede administrar participantes invitados y resolver vinculaciones.
- **Usuario:** registra gastos, consulta sus balances, registra abonos y confirma o rechaza abonos que recibe.
- **Participante invitado:** persona sin cuenta de Balanz que puede formar parte de un gasto o salida. No puede iniciar sesión ni consultar información privada hasta que su identidad se vincule con una cuenta.

### No es
- Una billetera digital.
- Un banco ni una pasarela de pagos.
- Un sistema que mueve dinero.
- Una aplicación pública de cobros.
- Un sistema contable o tributario.

## 3. Alcance funcional

### 3.1 MVP — primera versión

1. Inicio de sesión sencillo.
2. Gestión de usuarios por administrador.
3. Perfil y dashboard personal.
4. Registro de deudas individuales.
5. Registro de abonos parciales o completos.
6. Doble confirmación de abonos.
7. Cálculo de saldo pendiente.
8. Historial de movimientos por persona y por gasto.
9. Participantes invitados para gastos.
10. Seguridad implementada en FastAPI y PostgreSQL, con autorización aplicada en el backend.

### 3.2 V1

1. Registro de salidas y gastos grupales.
2. Distribución equitativa, personalizada o porcentual.
3. Cálculo de quién debe pagar a quién.
4. Generación persistente de deudas individuales desde la salida.
5. Historial de salidas.
6. Estadísticas personales.

### 3.3 V1.1

1. Calculadora privada para simplificar deudas introducidas manualmente.
2. Gastos recurrentes.
3. Filtros avanzados.

### 3.4 V1.2

1. Mejoras de experiencia móvil.
2. PWA opcional para agregar la web a la pantalla de inicio.
3. Accesibilidad, rendimiento y refinamiento visual.

### Fuera de alcance inicial
- Notificaciones push o SMS.
- Integración bancaria.
- Transferencias o cobros reales.
- OCR de recibos o inteligencia artificial.
- Aplicaciones nativas Android/iOS.
- Exportación PDF como requisito del MVP.
- Grupos permanentes obligatorios para registrar gastos.

## 4. Experiencia de usuario

### 4.1 Dashboard inicial

Al ingresar, el usuario debe comprender inmediatamente su situación.

**Bloques principales:**
- **Te deben:** suma de saldos pendientes a favor del usuario.
- **Debes:** suma de saldos pendientes que el usuario debe a otros.
- **Abonos por confirmar:** pagos recibidos que requieren acción del usuario.
- **Movimientos recientes:** deudas, gastos y abonos relevantes.
- **Acción principal:** botón “Registrar gasto”.

Los importes deben calcularse con abonos confirmados. Los abonos pendientes se muestran por separado y no reducen el saldo todavía.

### 4.2 Navegación móvil

Propuesta de navegación inferior:
- Inicio
- Movimientos
- Registrar gasto (acción destacada)
- Estadísticas
- Perfil

La navegación debe ser mobile-first. Formularios cortos, botones accesibles, textos legibles y tablas transformadas en tarjetas/listas en pantallas pequeñas.

### 4.3 Registro de gasto

La acción “Registrar gasto” presenta dos modalidades:

**A. Entre personas**
- Seleccionar la otra persona (usuario registrado o invitado).
- Indicar quién pagó.
- Indicar monto total.
- Indicar concepto.
- Fecha.
- Guardar.

Ejemplo: Cristian pagó USD 12 por un almuerzo y David debe devolverle USD 12.

**B. Salida grupal**
- Nombre o concepto de la salida.
- Fecha.
- Agregar participantes (usuarios registrados o invitados).
- Registrar cuánto pagó cada participante.
- Definir cuánto le corresponde a cada participante, mediante reparto equitativo, personalizado o porcentual.
- Revisar resumen y confirmar la salida.
- Generar automáticamente las deudas que correspondan.

No se debe exigir crear un grupo permanente antes de registrar una salida. Una salida puede ser un evento independiente con sus propios participantes. Los grupos permanentes pueden añadirse posteriormente como atajo para reutilizar listas de personas.

## 5. Reglas de negocio

### 5.1 Deuda individual
Una deuda representa una obligación entre dos participantes:
- Deudor.
- Acreedor.
- Monto original.
- Concepto y fecha mediante el gasto de origen.
- Saldo pendiente calculado.
- Estado.

El deudor y acreedor pueden ser usuarios registrados o participantes invitados.

### 5.2 Abonos y doble confirmación
1. El deudor registra un abono con monto, fecha, método y nota opcional.
2. El abono queda en estado `pending` / “Por confirmar”.
3. El saldo de la deuda no cambia por un abono pendiente.
4. El acreedor puede confirmar o rechazar el abono.
5. Si se confirma, el monto se descuenta del saldo pendiente.
6. Si se rechaza, no modifica el saldo.
7. Cuando la suma de abonos confirmados alcanza el monto original, la deuda pasa automáticamente a `settled` / “Saldada”.
8. No se debe permitir confirmar abonos que excedan el saldo disponible.
9. Las operaciones sensibles deben ejecutarse de forma transaccional para evitar inconsistencias por acciones simultáneas.

Métodos sugeridos: efectivo, transferencia, otro. No se procesa ni verifica una transferencia real.

### 5.3 Salida grupal y generación de deudas
Para cada participante:

`balance = total_pagado - cuota_asignada`

- Balance positivo: debe recibir dinero.
- Balance negativo: debe pagar dinero.
- Balance cero: está equilibrado.

La suma de las cuotas asignadas debe coincidir con el total del gasto. La suma de aportaciones debe coincidir con el total pagado registrado.

El sistema empareja participantes con balance negativo y positivo para producir transferencias/deudas que equilibren la salida. Cada relación generada se guarda como una deuda individual real, asociada al gasto grupal. No basta con mostrar una tabla de “quién debe” y “quién recibe”.

Ejemplo ilustrativo:
- Cristian pagó 40; su cuota era 15 → +25.
- David pagó 20; su cuota era 15 → +5.
- Andrés pagó 0; su cuota era 15 → -15.
- Mateo pagó 0; su cuota era 15 → -15.

Una liquidación válida:
- Andrés debe 15 a Cristian.
- Mateo debe 10 a Cristian.
- Mateo debe 5 a David.

Las deudas generadas mantienen el flujo de abonos y doble confirmación normal.

### 5.4 Invitados y vinculación posterior
- Un usuario puede agregar una persona invitada sin cuenta.
- El invitado se identifica con un registro de invitado y un nombre visible.
- Los gastos y deudas pueden referenciar a ese invitado.
- Un invitado no puede iniciar sesión ni consultar el sistema.
- Cuando se crea su cuenta, el administrador puede vincular el invitado con el perfil registrado.
- La vinculación debe conservar los gastos, deudas e historial previos.
- Antes de vincular, verificar que el perfil no esté asociado a otra persona y que el administrador tenga permiso.
- Evitar vincular automáticamente solo por coincidencia de nombre.

**Limitación funcional:** mientras el participante siga siendo invitado, no puede registrar abonos ni confirmar pagos desde su propia cuenta. Definir en UI cómo se administra un saldo de invitado hasta que se vincule (por ejemplo, mantenerlo como saldo pendiente de participante invitado).

### 5.5 Historial
El historial no debe limitarse a salidas grupales. Debe reunir:
- Gastos individuales entre dos personas.
- Gastos grupales.
- Deudas generadas.
- Abonos enviados, confirmados o rechazados.
- Deudas saldadas.

Filtros:
- Todos / Personas / Salidas.
- Persona involucrada.
- Rango de fechas.
- Estado.

Cada usuario ve los registros en los que participa, desde su perspectiva. No debe poder consultar movimientos privados de terceros que no le involucren.

### 5.6 Estadísticas personales
- Total que debe.
- Total que le deben.
- Total de abonos confirmados del período.
- Gastos personales por mes y categoría (si se implementan categorías).
- Número de salidas.
- Personas con más interacciones de gasto.

Distinguir entre **monto pagado por el usuario** y **cuota que le correspondía**. Si alguien paga USD 100 en una cena y su parte era USD 25, su gasto personal es USD 25, no USD 100.

### 5.7 Calculadora privada de deudas
Herramienta independiente:
- El usuario ingresa manualmente nombres y relaciones de deuda.
- La herramienta calcula saldos netos y propone una liquidación simplificada.
- No consulta balances reales de otros usuarios.
- No crea, edita ni cancela deudas de Balanz.
- No notifica a participantes.
- Puede ser una utilidad local en frontend; no requiere persistencia en base de datos para el MVP de esa función.

### 5.8 Gastos recurrentes
Plantillas para gastos repetitivos (cancha, suscripciones, almuerzos, etc.). Configuración: concepto, monto o regla de reparto, participantes y frecuencia. En primera implementación, generar un borrador que el usuario revise antes de publicar y crear deudas.

## 6. Modelo de datos propuesto

El modelo se centra en `expenses` y `expense_participants`. Tanto los gastos individuales como los grupales generan participantes y, cuando corresponda, deudas en `debts`.

### 6.1 Tablas

#### `profiles`
Perfil y credenciales gestionados por el backend FastAPI.
- `id UUID PRIMARY KEY`
- `email TEXT UNIQUE NOT NULL`
- `username TEXT UNIQUE NOT NULL`
- `display_name TEXT NOT NULL`
- `password_hash TEXT NOT NULL` — hash Argon2id; nunca se expone por API.
- `role TEXT NOT NULL DEFAULT 'member'` — `admin` o `member`
- `is_active BOOLEAN NOT NULL DEFAULT true`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- `updated_at TIMESTAMPTZ`

No guardar contraseñas ni PIN en texto plano. `password_hash` solo se utiliza en el backend y nunca se devuelve por API.

#### `sessions`
Sesiones opacas persistidas en PostgreSQL para autenticación con cookies `HttpOnly`.
- `id UUID PRIMARY KEY`
- `user_id UUID NOT NULL REFERENCES profiles(id)`
- `token_hash TEXT UNIQUE NOT NULL` — hash criptográfico del token opaco de sesión; nunca almacenar el token en texto plano.
- `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- `expires_at TIMESTAMPTZ NOT NULL`
- `revoked_at TIMESTAMPTZ NULL`
- `last_seen_at TIMESTAMPTZ NULL`
- `user_agent TEXT NULL`
- `ip_address TEXT NULL`

Permite revocación inmediata al cerrar sesión o desactivar una cuenta. Se crea junto con `profiles` en Fase 1.

#### `guests`
Participantes sin cuenta.
- `id UUID PRIMARY KEY`
- `created_by UUID NOT NULL REFERENCES profiles(id)`
- `display_name TEXT NOT NULL`
- `linked_user_id UUID NULL REFERENCES profiles(id)` — índice único parcial (`WHERE linked_user_id IS NOT NULL`).
- `linked_at TIMESTAMPTZ NULL`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`

`linked_user_id` permite vincular al invitado con una cuenta posteriormente. El índice único parcial evita asociar un mismo perfil a múltiples invitados.

#### `groups` (opcional; no es requisito para crear una salida)
Grupos permanentes reutilizables.
- `id UUID PRIMARY KEY`
- `name TEXT NOT NULL`
- `created_by UUID REFERENCES profiles(id)`
- `created_at TIMESTAMPTZ`
- `archived_at TIMESTAMPTZ NULL`

#### `group_members` (opcional)
- `group_id UUID REFERENCES groups(id)`
- `user_id UUID REFERENCES profiles(id)`
- `created_at TIMESTAMPTZ`
- PK compuesta (`group_id`, `user_id`)

#### `expenses`
Registro de gasto individual o grupal.
- `id UUID PRIMARY KEY`
- `created_by UUID NOT NULL REFERENCES profiles(id)`
- `group_id UUID NULL REFERENCES groups(id)` — opcional.
- `expense_type TEXT NOT NULL` — `individual` o `group`
- `title TEXT NOT NULL`
- `description TEXT NULL`
- `total_amount NUMERIC(12,2) NOT NULL CHECK (total_amount > 0)`
- `currency CHAR(3) NOT NULL DEFAULT 'USD'`
- `expense_date DATE NOT NULL`
- `status TEXT NOT NULL DEFAULT 'posted'` — `draft`, `posted`, `cancelled`
- `cancelled_by UUID NULL REFERENCES profiles(id)`
- `cancelled_at TIMESTAMPTZ NULL`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`

Una salida independiente no necesita `group_id`.

#### `expense_participants`
Personas que participan en un gasto y sus importes.
- `id UUID PRIMARY KEY`
- `expense_id UUID NOT NULL REFERENCES expenses(id)`
- `user_id UUID NULL REFERENCES profiles(id)`
- `guest_id UUID NULL REFERENCES guests(id)`
- `display_name_snapshot TEXT NOT NULL`
- `paid_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0)`
- `share_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (share_amount >= 0)`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`

Regla: exactamente uno entre `user_id` y `guest_id` debe tener valor. Agregar constraint CHECK. Evitar que la misma persona se agregue dos veces al mismo gasto.

#### `debts`
Deudas reales generadas por gasto individual o grupal.
- `id UUID PRIMARY KEY`
- `expense_id UUID NOT NULL REFERENCES expenses(id)`
- `debtor_participant_id UUID NOT NULL REFERENCES expense_participants(id)`
- `creditor_participant_id UUID NOT NULL REFERENCES expense_participants(id)`
- `original_amount NUMERIC(12,2) NOT NULL CHECK (original_amount > 0)`
- `status TEXT NOT NULL DEFAULT 'open'` — `open`, `settled`, `cancelled`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- `settled_at TIMESTAMPTZ NULL`

Deudor y acreedor deben ser participantes diferentes del mismo gasto. El saldo pendiente se calcula como `original_amount - SUM(payments.amount WHERE status='confirmed')`; no duplicar este valor como dato editable.

#### `payments`
Abonos propuestos por el deudor.
- `id UUID PRIMARY KEY`
- `debt_id UUID NOT NULL REFERENCES debts(id)`
- `submitted_by UUID NOT NULL REFERENCES profiles(id)`
- `amount NUMERIC(12,2) NOT NULL CHECK (amount > 0)`
- `payment_method TEXT NOT NULL` — `cash`, `transfer`, `other`
- `note TEXT NULL`
- `status TEXT NOT NULL DEFAULT 'pending'` — `pending`, `confirmed`, `rejected`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`
- `confirmed_by UUID NULL REFERENCES profiles(id)`
- `confirmed_at TIMESTAMPTZ NULL`
- `rejection_note TEXT NULL`

El usuario que confirma debe ser el acreedor registrado correspondiente. Los pagos de un participante invitado requieren una política explícita; no permitir que un usuario se haga pasar por invitado sin autorización.

### 6.2 Relaciones principales

- `profiles` contiene las cuentas y perfiles gestionados por FastAPI.
- `profiles` 1—N `sessions` (sesiones activas/revocadas).
- `profiles` 1—N `expenses` (creador).
- `expenses` 1—N `expense_participants`.
- `expenses` 1—N `debts`.
- `expense_participants` puede representar usuario o invitado.
- `debts` 1—N `payments`.
- `groups` N—N `profiles` mediante `group_members`.
- `guests` puede vincularse a `profiles` después de la creación de cuenta.

### 6.3 Notas de implementación del modelo
- Usar UUID para identificadores.
- Usar `NUMERIC(12,2)` para dinero; no usar float/double para cálculos monetarios.
- Definir constraints e índices para FKs, estado, fecha y participantes.
- Evitar borrar físicamente movimientos financieros; preferir estados `cancelled` y auditoría.
- El historial debe conservar el nombre mostrado en el momento del gasto (`display_name_snapshot`).
- Crear vistas o consultas seguras para obtener balances.
- El saldo debe considerar solo pagos confirmados.
- Implementar la publicación de un gasto grupal y la generación de deudas en una transacción/RPC para evitar resultados parciales.

## 7. Autenticación y autorización

### 7.1 Decisión de arquitectura

Neon proporciona PostgreSQL gestionado, pero no reemplaza un servicio de autenticación como Supabase Auth. Para mantener el stack elegido (Angular + FastAPI + Neon), la autenticación será responsabilidad del backend FastAPI.

Login previsto:
- El administrador crea las cuentas.
- El usuario inicia sesión con un único campo `identifier` (acepta `email` o `username`, normalizado en minúsculas y sin espacios en el backend) y contraseña.
- No existe registro público en el MVP.
- El usuario puede cambiar su contraseña.
- El backend verifica las credenciales y crea una sesión opaca en PostgreSQL.
- El administrador puede desactivar cuentas o iniciar un proceso de restablecimiento.

No usar el nombre de usuario, número de empleado ni información pública como secreto.

### 7.2 Implementación de autenticación

- Guardar contraseñas únicamente como hashes seguros, nunca en texto plano. Usar Argon2id mediante una librería mantenida.
- FastAPI valida credenciales y emite una sesión opaca persistida en PostgreSQL (`sessions`, almacenando únicamente el hash del token y nunca el token en texto plano) mediante cookie `HttpOnly`, `Secure` en producción y `SameSite=Lax`.
- En producción (Vercel) se opera bajo topología **same-origin** (Angular + `/api/*` en el mismo dominio). En desarrollo local Angular usa `proxy.conf.json` para redirigir `/api/*` a FastAPI y mantener paridad con producción.
- Proteger endpoints mediante dependencias de autenticación/autorización de FastAPI.
- Validar el rol y el estado activo de la cuenta en el servidor en cada operación protegida.
- Implementar cierre de sesión y expiración/renovación de sesión de forma segura, con revocación inmediata en base de datos.
- Aplicar limitación de intentos de inicio de sesión y respuestas genéricas ante credenciales incorrectas.
- Usar protección CSRF cuando la estrategia de cookies y el contexto de despliegue lo requieran.
- No almacenar tokens sensibles en `localStorage`.
- Los secretos de producción se configuran como variables de entorno del proveedor, nunca en el repositorio.

La estrategia de sesión confirmada es **sesiones opacas persistidas en PostgreSQL + cookie `HttpOnly` (`Secure` en producción, `SameSite=Lax`)**, compatible con el despliegue serverless same-origin en Vercel y con revocación inmediata.

### 7.3 Roles

- `admin`: gestión de cuentas, invitados y acciones administrativas.
- `member`: operaciones propias y sobre movimientos en los que participa.

El rol no debe confiarse al frontend. FastAPI debe verificar permisos en cada endpoint. No permitir que un usuario cambie su propio rol.

### 7.4 Perfiles

La tabla `profiles` será una tabla propia de la aplicación y no una extensión de `auth.users`.
- `id UUID PRIMARY KEY`.
- `email TEXT UNIQUE NOT NULL`.
- `username TEXT UNIQUE NOT NULL`.
- `display_name TEXT NOT NULL`.
- `password_hash TEXT NOT NULL`.
- `role TEXT NOT NULL DEFAULT 'member'`.
- `is_active BOOLEAN NOT NULL DEFAULT true`.
- Fechas de creación y actualización.

El backend debe ser el único componente autorizado para crear usuarios y modificar `password_hash` o `role`. Nunca devolver `password_hash` en respuestas API.

## 8. Seguridad y privacidad

La aplicación es privada, pero contiene información personal y relaciones de deuda.

Requisitos:
- Restringir el acceso directo a la base de datos: solo FastAPI debe conectarse con credenciales privadas.
- Un usuario solo puede consultar gastos y deudas en los que participa, o acciones administrativas autorizadas.
- Un usuario solo puede crear un gasto como creador y añadir participantes según reglas de negocio.
- Solo el deudor registrado puede proponer un abono para su deuda.
- Solo el acreedor registrado puede confirmar o rechazar el abono.
- Solo el administrador puede crear usuarios, desactivar cuentas y vincular invitados.
- No confiar en validaciones exclusivamente Angular.
- Validar montos, estados y permisos en base de datos/funciones seguras.
- No exponer `service_role` ni secretos en el bundle frontend.
- Usar HTTPS en producción.
- Limitar intentos de login.
- No almacenar datos bancarios ni números de tarjetas; no son necesarios.
- Registrar quién creó, confirmó, rechazó o canceló movimientos.
- Preferir cancelación lógica y conservar trazabilidad.
- Evitar que el administrador tenga acceso innecesario a credenciales o contraseñas.

**Regla de privacidad:** el dashboard de cada usuario muestra su propio balance y los movimientos en los que participa. No se debe crear un ranking público de deudas ni un listado global que revele balances privados de terceros.

## 9. Stack tecnológico

| Capa | Tecnología | Responsabilidad |
|---|---|---|
| Frontend | Angular 21 | SPA web mobile-first |
| Estado | Angular Signals | Estado reactivo de UI |
| Estilos | Tailwind CSS | Diseño responsive |
| Backend | Python + FastAPI | API REST, autenticación y reglas de negocio |
| Servidor local | Uvicorn | Ejecutar FastAPI durante desarrollo |
| Base de datos | PostgreSQL local en Docker | Desarrollo y pruebas locales |
| Base de datos gestionada | Neon PostgreSQL | Base de datos remota para despliegues |
| ORM / acceso a datos | SQLAlchemy 2.x | Modelos y consultas desde FastAPI |
| Migraciones | Alembic | Evolución versionada del esquema PostgreSQL |
| Hosting frontend | Vercel | Build y despliegue de Angular |
| Hosting backend | Vercel Functions con runtime Python/FastAPI | API desplegada como funciones serverless |
| Infraestructura y entorno local | Docker Compose + configuración Vercel | Reproducibilidad local y configuración de despliegue |
| Control de versiones | Git + GitHub | Repositorio, ramas y PRs |

**Separación de responsabilidades:**
- Angular consume exclusivamente la API FastAPI bajo `/api/*`; no se conecta directamente a Neon.
- FastAPI valida identidad, permisos y reglas de negocio, y accede a PostgreSQL.
- En local, PostgreSQL corre en un contenedor Docker, FastAPI se ejecuta con Uvicorn y Angular usa `proxy.conf.json` para enrutar `/api/*` a FastAPI.
- En el entorno desplegado, Angular y FastAPI se publican en Vercel bajo el mismo dominio (**same-origin**: SPA + `/api/*`) y FastAPI se conecta a Neon mediante variables de entorno.
- Neon aloja la base de datos; no gestiona usuarios, contraseñas ni autorización de Balanz.

La posibilidad de desplegar FastAPI en Vercel debe validarse con un endpoint mínimo durante la Fase 0. Vercel ejecuta FastAPI mediante su runtime Python/Functions; no se debe asumir que el contenedor local con Uvicorn se ejecutará idénticamente en producción. Si una limitación técnica o de plan impide el despliegue previsto, evaluar un host de contenedores alternativo sin cambiar el contrato de la API.

No agregar servicios adicionales ni proveedores de autenticación en el MVP sin una necesidad concreta.

## 10. Arquitectura de aplicación

Mantener una arquitectura modular y sencilla, separando claramente frontend, backend e infraestructura. No aplicar arquitectura hexagonal pesada si no aporta valor al MVP.

### Frontend Angular

Organización sugerida por dominios:
- `core/`: configuración, guards, interceptores y servicios globales.
- `shared/`: componentes, pipes y directivas reutilizables.
- `features/auth/`
- `features/dashboard/`
- `features/expenses/`
- `features/debts/`
- `features/payments/`
- `features/history/`
- `features/statistics/`
- `features/profile/`
- `features/admin/`
- `features/debt-calculator/` (cuando se implemente).

Angular consume endpoints REST de FastAPI. Mantener la lógica de negocio fuera de componentes visuales. Usar Signals para estado local/reactivo y servicios para consumir la API.

### Backend FastAPI

Separar por módulos funcionales, por ejemplo:
- `auth/`: login, logout, sesiones y gestión de credenciales.
- `users/`: perfiles, roles y administración.
- `expenses/`: gastos y participantes.
- `debts/`: deudas y balances.
- `payments/`: abonos y confirmaciones.
- `guests/`: invitados y vinculación.
- `common/`: configuración, dependencias, errores y utilidades.

Cada módulo puede contener router, schemas Pydantic, servicios y acceso a datos. Mantener reglas de negocio en servicios/casos de uso y no dentro de los routers.

### Persistencia

- PostgreSQL es la misma tecnología en local y en Neon.
- SQLAlchemy gestiona el acceso a datos.
- Alembic versiona cambios del esquema.
- Las migraciones deben poder ejecutarse tanto contra PostgreSQL local como contra Neon.
- Las operaciones críticas (publicar gastos, generar deudas, confirmar abonos) deben ejecutarse dentro de transacciones de base de datos.
- Usar el connection string de Neon apropiado para conexiones serverless; preferir la cadena pooled cuando corresponda.
- No duplicar reglas de autorización únicamente en Angular; FastAPI debe verificarlas siempre.

### Entornos

Mantener configuraciones separadas:
- `local`: Docker PostgreSQL + FastAPI/Uvicorn + Angular.
- `preview`: despliegues de prueba conectados a una rama/base de datos aislada de Neon, si el plan y el flujo lo permiten.
- `production`: frontend y API en Vercel, conectados a la base de datos de producción en Neon.

Nunca usar la base de datos de producción para pruebas destructivas.

## 11. Estructura de repositorio sugerida

```text
balanz/
├── api/
│   └── index.py                     # Entrypoint Python para Vercel Functions (/api/*)
├── docs/
│   ├── architecture/
│   │   ├── api-contracts.md
│   │   └── security.md
│   └── decisions/
│       └── ADR-001-stack-and-auth-foundation.md
├── frontend/
│   ├── src/app/
│   │   ├── core/                    # models, services, guards, interceptors
│   │   ├── shared/layout/           # AppShell responsive mobile-first
│   │   └── features/                # auth, dashboard, profile, admin (y futuras fases)
│   ├── proxy.conf.json              # Proxy local /api/* -> FastAPI
│   └── ...
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── cli.py                   # CLI bootstrap create-admin
│   │   ├── core/                    # config, security (Argon2id), csrf
│   │   ├── db/                      # base, session (NullPool serverless), models
│   │   └── modules/                 # auth, users (y módulos de Fase 2+)
│   ├── migrations/                  # Alembic
│   ├── tests/
│   ├── alembic.ini
│   └── pyproject.toml
├── infra/
│   ├── docker/
│   │   └── docker-compose.yml       # PostgreSQL 16 local
│   └── README.md                    # Guía local, Vercel Hobby y Neon Free
├── requirements.txt                 # Dependencias de runtime para Vercel Python
├── vercel.json                      # Configuración same-origin (Angular + /api/*)
├── .vercelignore
├── .env.example
├── .gitignore
└── README.md
```

La estructura exacta de configuración de Vercel debe seguir las convenciones vigentes del runtime Python y de Angular. No crear archivos JSON de configuración si Vercel puede detectar el framework automáticamente. Docker Compose se utiliza inicialmente para levantar PostgreSQL local; no es obligatorio contenerizar Angular ni FastAPI para el desarrollo local.

Mantener archivos `.env` locales fuera de Git. El repositorio solo debe contener `.env.example` con nombres de variables y valores ficticios.

## 12. Procesos principales

### 12.1 Crear deuda individual
1. Usuario autenticado abre “Registrar gasto”.
2. Selecciona “Entre personas”.
3. Selecciona usuario o invitado.
4. Indica quién pagó, monto, concepto y fecha.
5. Frontend valida campos para UX.
6. Operación segura crea `expenses`, dos `expense_participants` y una `debt`.
7. Ambos usuarios registrados ven el movimiento desde su perspectiva.

### 12.2 Registrar abono
1. Deudor abre una deuda.
2. Indica monto, método y nota.
3. Backend valida que sea el deudor y que el monto no supere el saldo disponible considerando reglas de pagos pendientes.
4. Se crea `payment` en estado `pending`.
5. Acreedor ve el abono en “Por confirmar”.
6. Acreedor confirma o rechaza.
7. Una función transaccional actualiza el estado del pago y, si corresponde, la deuda.
8. El saldo se recalcula con pagos confirmados.

### 12.3 Crear salida grupal
1. Usuario crea una salida sin requerir grupo permanente.
2. Añade usuarios e invitados.
3. Introduce aportaciones y cuotas individuales.
4. El sistema valida que aportaciones y cuotas sumen el total.
5. Presenta una vista previa de liquidación.
6. Al confirmar, crea gasto, participantes y deudas en una transacción.
7. Cada deuda entra al flujo habitual de pagos.

### 12.4 Vincular invitado
1. El invitado crea/recibe una cuenta.
2. El administrador busca el invitado y el perfil.
3. Confirma manualmente la identidad.
4. Una función segura actualiza la vinculación.
5. Los registros anteriores quedan asociados a la cuenta, conservando trazabilidad.

## 13. Diseño visual

Dirección: fintech moderna, limpia, confiable y amigable; no parecer una banca corporativa ni una plantilla genérica.

Nombre: **Balanz**  
Tagline propuesto: **“Las cuentas claras, sin complicaciones.”**

Pautas:
- Mobile-first.
- Paleta sugerida: verde profundo, fondos neutros, grises cálidos y acentos de estado.
- Tarjetas para “Te deben” y “Debes”.
- Estados claros: pendiente, por confirmar, rechazado, saldado.
- Barras de progreso en deudas.
- Historial cronológico.
- Confirmaciones explícitas antes de operaciones irreversibles.
- Accesibilidad: contraste, áreas táctiles y tipografía legible.
- Evitar mostrar datos de otras personas que el usuario no necesita conocer.

No fijar una paleta final ni crear logo definitivo hasta validar una propuesta visual.

## 14. Desarrollo local, despliegue y costos

### 14.1 Estrategia general

Desarrollar y validar Balanz primero en local. Solo cuando frontend, backend, migraciones y reglas de negocio funcionen correctamente, conectar los servicios remotos y desplegar.

**Desarrollo local:**
1. Docker Compose levanta un contenedor PostgreSQL.
2. FastAPI se ejecuta localmente con Uvicorn y se conecta al PostgreSQL del contenedor.
3. Angular se ejecuta con el servidor de desarrollo y usa `proxy.conf.json` para redirigir `/api/*` a FastAPI (paridad same-origin con producción).
4. Alembic aplica las migraciones sobre la base local.
5. Las pruebas automatizadas validan endpoints, reglas de negocio, permisos y cálculos.

**Despliegue:**
1. Crear el proyecto PostgreSQL en Neon.
2. Configurar las variables de entorno de producción en Vercel.
3. Aplicar las migraciones Alembic contra Neon.
4. Desplegar Angular y FastAPI en Vercel bajo topología same-origin (SPA + `/api/*` en el mismo dominio).
5. Verificar cookies (`HttpOnly`, `Secure`, `SameSite=Lax`) y encabezados de seguridad en el dominio real.
6. Ejecutar pruebas de humo y validar autenticación, persistencia y permisos.

El despliegue de FastAPI en Vercel debe probarse en Fase 0 con una API mínima. En local se usa Uvicorn; en Vercel el runtime administra la ejecución de las funciones. Si se decide mantener un despliegue basado en imagen Docker y un servidor Uvicorn persistente, será necesario seleccionar un proveedor de contenedores para el backend; Vercel seguirá alojando el frontend.

### 14.2 Neon Free

Neon ofrece PostgreSQL gestionado y un plan gratuito orientado a prototipos y proyectos pequeños. Los límites publicados pueden cambiar; verificar el detalle vigente antes de desplegar. La cuota gratuita publicada actualmente incluye límites de proyectos, cómputo, almacenamiento y transferencia. El cómputo puede escalar a cero tras inactividad.

- Usar una base local Docker para desarrollo diario.
- Usar Neon para integración, pruebas remotas y producción inicial.
- Mantener credenciales y connection strings solo en variables de entorno.
- Preferir connection pooling para aplicaciones serverless.
- Mantener backups/exportaciones periódicas; no asumir que el plan gratuito ofrece todas las garantías de recuperación de un servicio de pago.

### 14.3 Vercel Hobby

Vercel Hobby ofrece despliegue gratuito con límites y condiciones de uso. Verificar que el uso de Balanz siga siendo elegible para Hobby, especialmente si el proyecto se convierte en comercial o se ofrece como servicio a terceros.

- Desplegar frontend Angular.
- Validar el runtime Python para FastAPI y sus límites.
- Configurar variables de entorno separadas para Preview y Production.
- No incluir secretos en el código ni en variables públicas del frontend.
- Revisar límites de funciones, duración, memoria y transferencia.

### 14.4 Costos y límites

Objetivo: mantener el costo en USD 0 durante el desarrollo y el MVP, sin asumir que el nivel gratuito garantiza disponibilidad continua o que será suficiente indefinidamente.

- No activar recursos de pago ni exceder deliberadamente las cuotas.
- No introducir un dominio personalizado de pago al inicio.
- Revisar consumo de Neon y Vercel periódicamente.
- Mantener PostgreSQL local para evitar consumir recursos remotos durante el desarrollo.
- No almacenar archivos ni comprobantes en el MVP.
- Documentar cualquier servicio adicional antes de incorporarlo.

Referencias oficiales y límites sujetos a cambios:
- Neon Free: https://neon.com/pricing
- Neon connection pooling: https://neon.com/docs/connect/connection-pooling
- Vercel FastAPI: https://vercel.com/docs/frameworks/backend/fastapi
- Vercel Python runtime: https://vercel.com/docs/functions/runtimes/python
- Vercel Hobby: https://vercel.com/docs/plans/hobby
- Docker Compose: https://docs.docker.com/compose/
- FastAPI: https://fastapi.tiangolo.com/
- SQLAlchemy: https://docs.sqlalchemy.org/
- Alembic: https://alembic.sqlalchemy.org/

## 15. Plan de desarrollo sugerido

### Fase 0 — Preparación y entorno local *(Completada y mergeada en `develop`)*
- [x] Crear repositorio GitHub `balanz` y ramas `main` / `develop`.
- [x] Crear Angular 21 en `frontend/` con Tailwind CSS y `proxy.conf.json`.
- [x] Crear FastAPI en `backend/` con SQLAlchemy 2.x, Alembic y `GET /api/health`.
- [x] Crear `infra/docker/docker-compose.yml` para PostgreSQL 16 local.
- [x] Configurar variables de entorno locales y `.env.example`.
- [x] Validar migraciones Alembic (`upgrade`/`downgrade`) y conexión completa local.
- [x] Validar despliegue mínimo same-origin de Angular + FastAPI en Vercel Hobby.

**Criterio de salida:** cumplido.

### Fase 1 — Fundamentos y seguridad *(Completada, conectada a Neon Free y mergeada en `develop`)*
- [x] Diseñar y crear migración incremental con Alembic (`0002_profiles_and_sessions`: `profiles` y `sessions`; tablas financieras reservadas para Fase 2).
- [x] Crear perfiles, roles, administración de usuarios (`/api/admin/users`) y CLI bootstrap (`python -m app.cli create-admin`).
- [x] Implementar hash de contraseñas (Argon2id) y autenticación en FastAPI (`identifier` = email o username normalizado).
- [x] Implementar sesiones opacas en PostgreSQL (solo hash SHA-256), cookie `HttpOnly`/`SameSite=Lax`, login, logout y cambio de contraseña.
- [x] Crear dependencias `get_current_session`, `get_current_user` y `require_admin`.
- [x] Implementar protección CSRF same-origin (`Sec-Fetch-Site`, `Origin`, `Referer`) y rate limiting en login.
- [x] Crear suite de pruebas automatizadas (`32` pruebas backend `pytest`, `5` pruebas frontend Vitest).
- [x] Implementar layout responsive mobile-first, Login, Dashboard base, Perfil y Administración de usuarios en Angular 21.
- [x] Configurar separación de entornos (`local`, `preview`, `production`) y documentar contratos API, seguridad y guía de conexión a Neon Free.
- [x] Conectar entorno remoto de Neon Free, validar despliegue en Vercel y promover PR a `develop`.

### Fase 2 — Gastos individuales *(Completada, validada en Vercel + Neon y mergeada en `develop`)*
- [x] Modelos financieros (`guests`, `expenses`, `expense_participants`, `debts`, `payments`) y migración Alembic `0003_financial_core_tables` con `NUMERIC(12,2)` y constraints en PostgreSQL.
- [x] Directorio de usuarios activos (`/api/users/directory`), gestión de invitados (`/api/guests`) y vinculación manual por admin (`/api/admin/guests/{id}/link`) conservando historial y `display_name_snapshot`.
- [x] Registro transaccional de gastos individuales (`/api/expenses/individual`) y cancelación lógica (`/api/expenses/{id}/cancel`) sin borrado físico.
- [x] Dashboard personal (`/api/dashboard`), detalle de deudas (`/api/debts`, `/api/debts/{id}`) e historial con filtros (`/api/history`) con aislamiento estricto por participante.
- [x] Frontend Angular 21 mobile-first: Dashboard real, Registrar gasto “Entre personas” (con creación inline de invitado), Detalle de deuda, Historial con filtros y pestaña Admin de vinculación de invitados.
- [x] Pruebas automatizadas (`47` pruebas backend `pytest` + `9` pruebas frontend Vitest) y actualización de contratos API.
- [x] Migración `0003_financial_core_tables` aplicada en Neon Free, validada en Vercel Preview y promovida por PR a `develop`.

### Fase 3 — Pagos *(Completada y publicada en `develop` y `main` — MVP cerrado)*
- [x] Registro de abonos parciales o completos (`POST /api/debts/{id}/payments`) con reserva de cupo para pendientes (Opción A) y soporte de abonos externos trazables para invitados sin cuenta.
- [x] Doble confirmación transaccional (`POST /api/payments/{id}/confirm`, `POST /api/payments/{id}/reject`) con bloqueo `SELECT ... FOR UPDATE` contra concurrencia y sobrepagos.
- [x] Transición automática a `settled` + `settled_at` al llegar a saldo `0.00`, y bandeja de abonos por confirmar (`GET /api/payments/pending-confirmations`).
- [x] Historial unificado con eventos de abonos (`pending`, `confirmed`, `rejected`) y deudas.
- [x] Frontend Angular 21: formulario de abonos y confirmación/rechazo en `/debts/:id`, bandeja interactiva **Abonos por confirmar** en `/dashboard`, barra de progreso reactiva e historial ampliado.
- [x] Pruebas automatizadas (`50` backend `pytest` + `11` frontend Vitest) y contratos API actualizados.
- [x] Validado en Vercel + Neon y promovido a `develop` y `main`.

### Fase 4 — Salidas grupales *(Completada y mergeada en `develop`)*
- [x] Validación estricta de campos numéricos (`appDecimalInput`) para impedir letras y limitar a 2 decimales en todos los montos y porcentajes.
- [x] Motor exacto de reparto (`equal`, `custom`, `percentage`) con redondeo determinista a centavos (Opción A) y minimización de transferencias con `Decimal`.
- [x] Endpoints de salidas grupales sin grupos permanentes obligatorios: `POST /api/expenses/group/preview`, `POST /api/expenses/group`, `GET /api/expenses/group` y `GET /api/expenses/group/{expense_id}` (con aislamiento estricto de privacidad e integración nativa con abonos de Fase 3 y cancelación lógica).
- [x] Frontend Angular 21: selector **Entre personas / Salida grupal** en `/expenses/new`, gestión de participantes (usuarios + invitados + creación rápida inline), vista previa antes de confirmar, detalle dedicado `/outings/:id` e historial de salidas en `/history`.
- [x] Pruebas automatizadas (`53` pruebas backend `pytest` de motor/API/privacidad/pagos + `15` pruebas frontend Vitest de directiva numérica, creación con vista previa y detalle de salida) y contratos API actualizados.
- [x] Validación en Vercel Preview y promoción por PR a `develop`.

### Fase 5 — Estadísticas y pulido *(Completada, migración 0004 aplicada y mergeada en `develop`)*
- [x] Estadísticas personales (`GET /api/stats` y vista `/stats`): distinción entre monto pagado (`total_paid_amount`) y gasto personal real (`total_personal_share`), abonos confirmados del período, conteo de salidas grupales e individuales, gasto mensual y personas con más interacciones, con filtros de período.
- [x] Dashboard ampliado (`people_balances` en `/api/dashboard`) y filtro **Quién me debe / A quién debo** (`direction=owed_to_me | i_owe` en `/api/history`), permitiendo ver rápidamente por persona cuánto te deben y cuánto debes.
- [x] Sistema centralizado de variables CSS de paleta de colores (`--balanz-*` en `frontend/src/styles.css`), selector de **Modo claro / Modo oscuro** y modo de **Privacidad de saldos** (icono de ojo estilo bancario que enmascara los totales `Te deben` / `Debes` / `Balance neto` como `USD ****.**`).
- [x] Mejora UX en salidas grupales (`/expenses/new`): ingreso del **valor total de la factura** con modalidad **Pagó una persona** (asignación automática del total) o **Pagaron por partes** (con indicador en vivo de faltante y botón rápido **Asignar restante**).
- [x] **Cuadre bilateral de cuentas (`/offsets` y `/api/offsets/*`):** migración Alembic `0004_account_offsets` (`account_offsets` + `payments.offset_id` + `payment_method = 'offset'`), selección automática FIFO con checkboxes opcionales, vista previa Antes → Después, abonos espejo con trazabilidad cruzada para ambas partes y doble confirmación transaccional (`confirm`, `reject`, `cancel`).
- [x] Pulido responsive, accesibilidad (`aria-pressed`, `role="group"`, foco visible global), revisión de seguridad (`docs/architecture/security.md`) y pruebas automatizadas.
- [x] Migración `0004_account_offsets` aplicada en Neon Free, validada en Vercel Preview y promovida por PR a `develop`.

### Fase 6 — V1.1 *(Implementada en `feat/phase-6-v1-1`, lista para migración 0005 en Neon y PR a `develop`)*
- [x] **Mejoras basadas en uso real:** privacidad con icono de ojo acotada únicamente a los totales `Te deben` / `Debes` / `Balance neto` (manteniendo visibles los movimientos), paginación real en `GET /api/history` y Movimientos (`20` por página), y lenguaje/ayudante clarificado en salidas grupales (**Partes iguales / Monto por persona / Por porcentaje**, `"Le corresponde pagar (USD)"`, botón **Repartir restante en partes iguales**).
- [x] **Calculadora privada de deudas (`/calculator`):** utilidad 100% local en frontend, independiente de las deudas reales de Balanz, con cálculo exacto en centavos de saldos netos, liquidación mínima simplificada y copia de resumen.
- [x] **Gastos recurrentes (`/recurring` y `/api/recurring/*`):** migración Alembic `0005_recurring_templates` (`recurring_templates`), CRUD privado por usuario con frecuencias (`weekly`, `biweekly`, `monthly`, `custom`) y flujo de **borrador revisable** (`/expenses/new?template=<id>`) que avanza `next_due_date` al publicar sin crear deudas automáticamente.
- [x] Pruebas automatizadas (`58` pruebas backend `pytest` + `26` pruebas frontend Vitest) y contratos API actualizados.
- [ ] Aplicar migración `0005_recurring_templates` en Neon Free, validar en Vercel Preview y promover por PR a `develop`.

## 16. Criterios de aceptación del MVP

- Un administrador puede crear y desactivar usuarios.
- Un usuario puede iniciar y cerrar sesión.
- La sesión se mantiene al recargar la página.
- Un usuario no puede consultar movimientos ajenos.
- Se puede registrar una deuda entre dos personas.
- La deuda aparece en las vistas de deudor y acreedor.
- El deudor puede registrar un abono parcial.
- El abono queda pendiente y no reduce el saldo.
- El acreedor puede confirmarlo o rechazarlo.
- Solo un abono confirmado reduce el saldo.
- La deuda se marca saldada al llegar a cero.
- No se aceptan montos negativos, cero ni sobrepagos.
- El historial incluye gastos individuales, no solo salidas grupales.
- Se puede agregar un invitado sin cuenta.
- El frontend funciona correctamente en móvil y escritorio.
- FastAPI impide accesos no autorizados mediante autenticación y autorización verificadas en servidor.
- Las credenciales se almacenan únicamente como hashes seguros.

## 17. Decisiones técnicas y de negocio

### 17.1 Decisiones confirmadas (Fases 0, 1 y 2)
1. **Topología en Vercel:** enfoque **same-origin** (Angular + `/api/*` bajo el mismo dominio en Vercel). En local se usa `proxy.conf.json` en Angular para redirigir `/api/*` a FastAPI y mantener paridad con producción.
2. **Estrategia de sesiones:** sesiones opacas persistidas en PostgreSQL (`sessions`, almacenando únicamente el hash SHA-256 del token y nunca el token en texto plano) + cookie `HttpOnly` (`Secure` en producción, `SameSite=Lax`).
3. **Identificador de login:** campo único `identifier` que acepta `email` o `username`, normalizado en minúsculas y sin espacios en el backend.
4. **Migraciones incrementales:** Fase 1 creó `profiles` y `sessions`; Fase 2 crea el núcleo financiero (`guests`, `expenses`, `expense_participants`, `debts`, `payments`) para calcular saldos reales desde el inicio.
5. **Grupos permanentes:** pospuestos; las salidas independientes funcionan sin grupo.
6. **Invitados — visibilidad y pagos (Fase 2/3):** los invitados son visibles y reutilizables por su creador y por administradores; las deudas aparecen en el balance e historial de la contraparte registrada y, al vincularse manualmente por un `admin` (`linked_user_id`), todo el historial previo pasa a la nueva cuenta. Mientras un invitado deudor no esté vinculado, el saldo permanece abierto o únicamente el acreedor registrado puede registrar/confirmar un abono externo con trazabilidad (`submitted_by = acreedor`).
7. **Edición y cancelación de gastos publicados (Fase 2):** los gastos publicados no se editan ni borran físicamente; solo su creador (o un `admin`) puede cancelarlos lógicamente (`status = 'cancelled'`, cancelando su deuda asociada) siempre que no tengan abonos confirmados ni pendientes.
8. **Pagos pendientes simultáneos (Fase 3 — Opción A):** los abonos `pending` no reducen el saldo pendiente mostrado hasta ser confirmados por el acreedor, pero reservan cupo al proponer nuevos abonos (`monto <= saldo_pendiente - SUM(pending)`). Al rechazar un abono el cupo se libera automáticamente. Las operaciones de propuesta y confirmación bloquean la deuda con `SELECT ... FOR UPDATE` dentro de una transacción para prevenir sobrepagos concurrentes.
9. **Reparto grupal y redondeo de centavos (Fase 4 — Opción A):** el reparto equitativo y porcentual calcula cuotas en centavos enteros (`ROUND_DOWN`) y distribuye los centavos sobrantes (`+0.01` cada uno) de forma determinista a los primeros participantes del listado, asegurando que la suma de cuotas coincida exactamente con el total del gasto y mostrándolo en la vista previa antes de confirmar.
10. **Cuadre bilateral de cuentas (Fase 5 — Opciones A y A):** las cuentas cruzadas entre dos personas se compensan mediante acción explícita de cuadre (no automático al crear gastos) usando abonos espejo (`payment_method = 'offset'`, vinculados a `account_offsets.id`) con selección FIFO por defecto + checkboxes opcionales para incluir/excluir deudas concretas. Entre usuarios registrados requiere **doble confirmación** de la contraparte (reservando cupo sin alterar saldos mientras esté `pending`); con invitados sin cuenta se aplica de inmediato con trazabilidad del usuario registrado.

### 17.2 Decisiones pendientes de confirmar
*(Todas las decisiones de negocio previstas para MVP y V1 Fase 4 han sido confirmadas.)*

## 18. Instrucciones para el agente de desarrollo

El agente debe tratar este documento como contexto funcional y técnico base.

### Reglas de trabajo
- No inventar requisitos ni cambiar reglas de negocio sin explicar el motivo.
- Antes de implementar una decisión pendiente que afecte datos o seguridad, presentar opciones y pedir confirmación.
- Trabajar incrementalmente por fases; no construir toda la aplicación en un único cambio.
- Priorizar primero un MVP funcional.
- Mantener el costo en USD 0 usando planes gratuitos y evitando servicios de pago.
- Mantener FastAPI como backend de negocio y no introducir otro backend o proveedor sin necesidad.
- No implementar notificaciones push.
- No implementar transferencias reales.
- No crear grupos permanentes obligatorios.
- Mantener separadas la calculadora privada y las deudas reales.
- No revelar balances de terceros.
- No confiar en validaciones del frontend para seguridad.
- Nunca exponer contraseñas, hashes, connection strings ni secretos en Angular.
- Crear migraciones SQL versionadas para cada cambio de esquema.
- Probar desde el inicio la autenticación, autorización y aislamiento de datos en los endpoints FastAPI.
- Añadir pruebas para cálculos monetarios, permisos, abonos y generación de deudas.
- Usar datos sintéticos en desarrollo.
- Mantener documentación actualizada cuando cambie el modelo o las reglas.
- Explicar brevemente cada entrega: objetivo, archivos afectados, cómo probar y decisiones tomadas.

### Flujo Git sugerido
- `main`: versión estable.
- `develop`: integración.
- `feat/nombre-funcionalidad`: ramas desde `develop`.
- Integrar `feat/*` a `develop` mediante Pull Request.
- Promover `develop` a `main` mediante Pull Request.
- No hacer commits directos a `main`.

### Primera tarea sugerida para el agente
Leer este documento, resumir las decisiones confirmadas y pendientes, proponer el plan de implementación de Fase 0 y Fase 1, y esperar aprobación antes de generar código. No implementar todavía todas las funcionalidades.

## 19. Referencias oficiales

- Neon Pricing: https://neon.com/pricing
- Neon Connection Pooling: https://neon.com/docs/connect/connection-pooling
- Vercel FastAPI: https://vercel.com/docs/frameworks/backend/fastapi
- Vercel Python Runtime: https://vercel.com/docs/functions/runtimes/python
- Vercel Hobby: https://vercel.com/docs/plans/hobby
- Docker Compose: https://docs.docker.com/compose/
- FastAPI: https://fastapi.tiangolo.com/
- Uvicorn: https://www.uvicorn.org/
- SQLAlchemy: https://docs.sqlalchemy.org/
- Alembic: https://alembic.sqlalchemy.org/
- Angular: https://angular.dev/
- Tailwind CSS: https://tailwindcss.com/docs
