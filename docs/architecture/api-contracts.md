# Contratos de API — Balanz

Todos los endpoints se exponen bajo `/api/*` en el mismo origen (*same-origin*) que la SPA Angular (`proxy.conf.json` en local y `vercel.json` en Vercel).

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

### `PATCH /api/auth/me`
Actualiza el `display_name` y/o el `@username` del usuario autenticado. El `email` de registro no se modifica desde este endpoint. Protegido contra CSRF same-origin.

- **Body (todos los campos opcionales):**
  ```json
  {
    "display_name": "Cristian Chancusig",
    "username": "cristian.c"
  }
  ```
- **200 OK:** `UserPublicResponse`.
- **401 Unauthorized:** sin sesión válida.
- **403 Forbidden:** rechazo por política de origen (CSRF).
- **409 Conflict:** el nombre de usuario ya está en uso por otra cuenta.
- **422 Unprocessable Entity:** formato de `username` o `display_name` inválido.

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

Jerarquía de roles: **`admin` > `manager` (Gestor) > `member` (Miembro)**.
- Sin sesión → `401 Unauthorized`.
- Sesión con `role = "member"` → `403 Forbidden`.
- Sesión con `role = "manager"`: puede listar usuarios, crear cuentas `member`, restablecer contraseñas de `member` y listar/vincular invitados (no hacia cuentas `admin`). No puede editar cuentas, cambiar roles, desactivar, eliminar ni modificar cuentas `admin` o `manager`.
- Sesión con `role = "admin"`: control total.

### `GET /api/admin/users`
Lista cuentas registradas ordenadas por fecha de creación descendente (`admin` y `manager`).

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
Crea una nueva cuenta administrada (`admin` puede asignar `member | manager | admin`; `manager` solo puede crear `member`).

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
- **403 Forbidden:** intento de un `manager` de asignar rol `manager` o `admin`.
- **409 Conflict:** email o username ya existente.
- **422 Unprocessable Entity:** formato de email/username o longitud de contraseña inválidos.

### `PATCH /api/admin/users/{user_id}`
Solo **`admin`**. Actualiza `email`, `display_name`, `username`, `role` (`admin | manager | member`) o `is_active`. Al pasar `is_active` a `false`, revoca inmediatamente todas las sesiones activas de ese usuario en la misma transacción.

- **Body (todos los campos opcionales):**
  ```json
  {
    "email": "nuevo@correo.com",
    "display_name": "Nuevo Nombre",
    "username": "nuevo.usuario",
    "role": "manager",
    "is_active": false
  }
  ```
- **200 OK:** `UserPublicResponse`.
- **400 Bad Request:** intento del administrador de cambiar su propio rol o desactivar su propia cuenta.
- **403 Forbidden:** si quien llama no es `admin`.
- **404 Not Found:** usuario inexistente.
- **409 Conflict:** el nuevo `email` o `username` ya está en uso por otra cuenta.

### `DELETE /api/admin/users/{user_id}`
Solo **`admin`**. Elimina permanentemente una cuenta **solo cuando no posee historial financiero o compartido** (gastos, participaciones, pagos, invitados ni cuadres bilaterales). Limpia sus sesiones y plantillas recurrentes privadas en la misma transacción.

- **204 No Content:** cuenta eliminada permanentemente.
- **400 Bad Request:** intento del administrador de eliminar su propia cuenta.
- **403 Forbidden:** si quien llama no es `admin`.
- **404 Not Found:** usuario inexistente.
- **409 Conflict:** la cuenta tiene registros asociados; debe desactivarse en su lugar.

### `POST /api/admin/users/{user_id}/reset-password`
Restablece la contraseña de un usuario y revoca inmediatamente todas sus sesiones activas (`admin` sobre cualquier cuenta; `manager` únicamente sobre cuentas `member`).

- **Body:**
  ```json
  {
    "new_password": "NewTempPassword123!"
  }
  ```
- **200 OK:** `{"detail": "Contraseña restablecida y sesiones anteriores revocadas"}`.
- **403 Forbidden:** intento de un `manager` de restablecer la clave de una cuenta `admin` o `manager`.
- **404 Not Found:** usuario inexistente.
- **422 Unprocessable Entity:** contraseña menor a 8 caracteres.

---

## Directorio e Invitados

### `GET /api/users/directory`
Devuelve usuarios activos seleccionables con campos mínimos (`id`, `username`, `display_name`). No expone correos, roles ni balances.

- **Query params opcionales:** `include_self` (`false` por defecto), `search`.
- **200 OK:** `{"items": [{"id": "uuid", "username": "david", "display_name": "David"}], "total": 1}`.

### `GET /api/guests`
Lista participantes invitados visibles:
- `member`: solo invitados creados por el usuario autenticado.
- `manager` y `admin`: todos los invitados del sistema.
- **Query params opcionales:** `linked` (`true | false`), `search`.

### `POST /api/guests`
Crea un participante invitado sin cuenta (`201 Created`). Requiere CSRF same-origin.

- **Body:** `{"display_name": "Mateo"}`.

### `POST /api/admin/guests/{guest_id}/link` *(`admin` y `manager`)*
Vincula manualmente un invitado a una cuenta activa (`profiles.id`). Conserva `display_name_snapshot` e historial previo, haciendo visibles automáticamente las deudas anteriores en la cuenta vinculada.

- **Body:** `{"user_id": "uuid"}`.
- **200 OK:** `GuestResponse` actualizado con `linked_user_id` y `linked_at`.
- **400 Bad Request:** cuenta destino inactiva.
- **403 Forbidden:** intento de un `manager` de vincular un invitado a una cuenta `admin`.
- **404 Not Found:** invitado o cuenta destino inexistente.
- **409 Conflict:** invitado ya vinculado, perfil ya vinculado a otro invitado, o ambos coexisten como participantes en un mismo gasto.

---

## Gastos individuales, Deudas, Dashboard e Historial

> Todos los importes monetarios se serializan como decimales exactos con 2 posiciones (`"12.50"`, `NUMERIC(12,2)`). Cada usuario consulta exclusivamente los movimientos en los que participa (incluyendo deudas heredadas tras vincular un invitado).

### `POST /api/expenses/individual`
Crea atómicamente un gasto individual (`posted`), dos `expense_participants` (con `display_name_snapshot`) y una `debt` (`open`).

- **Body:**
  ```json
  {
    "title": "Almuerzo",
    "description": "Menú del día",
    "amount": "12.50",
    "currency": "USD",
    "expense_date": "2026-12-08",
    "counterparty_type": "user",
    "counterparty_id": "uuid",
    "payer": "me"
  }
  ```
- **201 Created:** `{"expense_id": "uuid", "status": "posted", "debt": { ...DebtItemResponse }}`.
- **400 Bad Request:** contraparte igual al usuario actual o cuenta inactiva.
- **404 Not Found:** usuario o invitado no encontrado / sin permiso de acceso.
- **422 Unprocessable Entity:** monto `<= 0` o más de 2 decimales.

### `PATCH /api/expenses/{expense_id}`
Actualiza `title`, `description` y `expense_date` de un gasto existente (individual o grupal) y, en gastos individuales abiertos sin abonos pendientes ni confirmados, permite además actualizar `amount` e intercambiar quién pagó (`swap_payer: true`). Solo permitido al creador del gasto o `admin`, y bloqueado si el gasto está `cancelled` o completamente `settled` (saldado). Requiere CSRF same-origin.

- **Body (campos opcionales):**
  ```json
  {
    "title": "Almuerzo oficina",
    "description": "Menú ejecutivo",
    "amount": "22.50",
    "expense_date": "2026-12-20",
    "swap_payer": false
  }
  ```
- **200 OK:** `{"id": "uuid", "title": "Almuerzo oficina", "description": "Menú ejecutivo", "total_amount": "22.50", "expense_date": "2026-12-20", "updated_at": "2026-12-21T18:00:00Z"}`.
- **400 Bad Request:** intento de editar `amount` o `swap_payer` en una salida grupal.
- **403 Forbidden:** usuario sin permiso para editar el gasto.
- **404 Not Found:** gasto inexistente.
- **409 Conflict:** el gasto está cancelado, ya está saldado, o se intenta cambiar monto/pagador cuando ya existen abonos pendientes o confirmados.

### `POST /api/expenses/{expense_id}/cancel`
Cancela lógicamente un gasto (`status = 'cancelled'`) y sus deudas asociadas sin borrado físico. Solo permitido al creador del gasto o `admin`, y únicamente si no existen abonos `pending` o `confirmed`.

- **200 OK:** `{"detail": "Gasto cancelado correctamente"}`.
- **403 Forbidden:** usuario sin permiso sobre el gasto.
- **409 Conflict:** gasto ya cancelado o con abonos pendientes/confirmados.

### `GET /api/dashboard`
Resumen personal del usuario autenticado (saldos calculados solo con abonos `confirmed`; `pending` no reduce saldo), incluyendo el desglose abierto por persona (`people_balances`):
```json
{
  "currency": "USD",
  "owed_to_me_total": "15.00",
  "i_owe_total": "4.50",
  "net_balance": "10.50",
  "pending_confirmations_count": 0,
  "open_debts_count": 2,
  "recent_debts": [ /* últimos 5 DebtItemResponse */ ],
  "people_balances": [
    {
      "person_key": "user:uuid",
      "display_name": "David",
      "is_guest_unlinked": false,
      "owed_to_me": "15.00",
      "i_owe": "0.00",
      "net_balance": "15.00",
      "open_debts_count": 1
    }
  ]
}
```

### `GET /api/debts` y `GET /api/debts/{debt_id}`
- `GET /api/debts`: lista deudas propias con filtros opcionales `direction` (`owed_to_me | i_owe`), `status` (`open | settled | cancelled`) y `search`.
- `GET /api/debts/{debt_id}`: detalle completo de deuda propia (incluyendo `payments`, `confirmed_paid`, `pending_amount`, `remaining_amount`, `can_cancel_expense`). Devuelve `404` ante terceros no participantes.

### `GET /api/history`
Historial cronológico propio paginado (reúne tanto `event_type: "debt"` como `event_type: "payment"`) con filtros opcionales: `category` (`all | individual | group`), `direction` (`owed_to_me | i_owe`), `status` (`open | settled | cancelled | pending | confirmed | rejected`), `person`, `date_from`, `date_to`, `page` (`>= 1`, default `1`) y `page_size` (`1..100`, default `20`).

- **200 OK:** `{"items": [...], "total": 42, "page": 1, "page_size": 20, "total_pages": 3, "has_next": true, "has_prev": false}`.

---

## Pagos y doble confirmación

> Todas las mutaciones de abonos bloquean la fila `debts` con `SELECT ... FOR UPDATE` dentro de una transacción para prevenir sobrepagos por concurrencia.

### `POST /api/debts/{debt_id}/payments`
Registra un abono sobre una deuda abierta. Requiere CSRF same-origin.

- **Reglas:**
  - **Deudor registrado:** crea el abono en estado `pending` (“Por confirmar”), reservando cupo (`monto <= saldo_pendiente - SUM(pending)`). No reduce el saldo hasta la confirmación del acreedor.
  - **Deudor invitado sin cuenta:** únicamente el acreedor registrado puede registrar un abono externo trazable (`submitted_by = confirmed_by = acreedor`, `status = "confirmed"`). Si el saldo llega a `0.00`, la deuda pasa automáticamente a `settled`.
- **Body:**
  ```json
  {
    "amount": "8.50",
    "payment_method": "transfer",
    "note": "Transferencia Banco Pichincha"
  }
  ```
- **201 Created:** `{"payment": PaymentSummaryResponse, "debt": DebtDetailResponse}`.
- **403 Forbidden:** acreedor intentando proponer abono en nombre de un deudor registrado.
- **404 Not Found:** deuda inexistente o tercero no participante.
- **409 Conflict:** deuda cerrada/cancelada o monto mayor al cupo disponible (`original - confirmed - pending`).
- **422 Unprocessable Entity:** monto `<= 0` o método inválido.

### `GET /api/payments/pending-confirmations`
Devuelve la bandeja de abonos `pending` sobre deudas `open` donde el usuario autenticado es el acreedor.

- **200 OK:** `{"items": [PendingConfirmationItem...], "total": 1}`.

### `POST /api/payments/{payment_id}/confirm`
Confirma un abono `pending` (solo el acreedor registrado). Descuenta el monto del saldo pendiente y, si `SUM(confirmed) == original_amount`, marca la deuda como `settled` con `settled_at`.

- **200 OK:** `{"payment": PaymentSummaryResponse, "debt": DebtDetailResponse}`.
- **403 Forbidden:** deudor intentando confirmar su propio abono.
- **404 Not Found:** abono inexistente o tercero no participante.
- **409 Conflict:** abono ya procesado, deuda cerrada o sobrepago.

### `POST /api/payments/{payment_id}/reject`
Rechaza un abono `pending` (solo el acreedor registrado). No modifica el saldo pendiente y libera el cupo reservado.

- **Body:** `{"rejection_note": "Motivo opcional"}`.
- **200 OK:** `{"payment": PaymentSummaryResponse, "debt": DebtDetailResponse}`.
- **403 Forbidden / 404 Not Found / 409 Conflict:** mismas garantías de permisos y doble procesamiento.

### `POST /api/payments/bulk`
Registra de forma atómica un **pago masivo** que distribuye el monto (o el 100 % del saldo disponible si se omite `amount`) en orden FIFO entre todas las deudas abiertas con una misma persona, bloqueando las filas de `debts` en orden determinista (`FOR UPDATE`). Requiere CSRF same-origin.

- **Body:**
  ```json
  {
    "counterparty_kind": "user",
    "counterparty_id": "uuid",
    "direction": "i_owe",
    "payment_method": "transfer",
    "amount": "23.50",
    "note": "Pago total de deudas"
  }
  ```
- **201 Created:** `BulkPaymentResponse` (`total_amount`, `currency`, `payments_count`, `settled_debts_count`, `status`, `items[]`).
- **403 Forbidden:** intento de registrar cobro directo (`direction = "owed_to_me"`) sobre una cuenta registrada (solo permitido para invitados sin cuenta).
- **409 Conflict:** sin deudas abiertas disponibles o monto superior al cupo acumulado disponible.

### `POST /api/payments/confirm-bulk`
Confirma de forma atómica múltiples abonos `pending` del acreedor autenticado (ideal tras recibir un pago masivo), saldando automáticamente las deudas que lleguen a `0.00`. Requiere CSRF same-origin.

- **Body:** `{"payment_ids": ["uuid-1", "uuid-2"]}`.
- **200 OK:** `{"confirmed_count": 2, "settled_debts_count": 2, "total_amount": "23.50", "currency": "USD"}`.

---

## Salidas grupales

> Las salidas grupales funcionan sin grupos permanentes obligatorios, admiten múltiples pagadores, participantes registrados e invitados, tres modos de reparto (`equal`, `custom`, `percentage`) y redondeo determinista a centavos (`ROUND_DOWN` a centavos enteros + reparto de `+0.01` a los primeros participantes del listado). La liquidación minimiza transferencias emparejando deudores y acreedores con aritmética exacta (`Decimal`).

### `POST /api/expenses/group/preview`
Calcula la distribución de cuotas, balances individuales (`paid_amount - share_amount`) y transferencias sugeridas **sin persistir datos**.

- **Body:**
  ```json
  {
    "title": "Cena grupal",
    "description": "Pizzería",
    "currency": "USD",
    "expense_date": "2026-12-08",
    "split_mode": "equal",
    "participants": [
      {"kind": "user", "id": "uuid-1", "paid_amount": "40.00"},
      {"kind": "user", "id": "uuid-2", "paid_amount": "20.00"},
      {"kind": "guest", "id": "uuid-3", "paid_amount": "0.00"}
    ]
  }
  ```
  - En `split_mode = "custom"`, cada participante incluye `"share_amount"` y su suma debe coincidir exactamente con el total aportado.
  - En `split_mode = "percentage"`, cada participante incluye `"share_percentage"` y la suma debe ser exactamente `100.00`.
- **200 OK:** devuelve `total_amount`, `participants[]` (`paid_amount`, `share_amount`, `balance`) y `transfers[]` (`debtor_*`, `creditor_*`, `amount`).
- **400 Bad Request / 422 Unprocessable Entity:** menos de 2 participantes, participantes duplicados, creador ausente en la salida, total `<= 0` o suma de cuotas/porcentajes inconsistente.

### `POST /api/expenses/group`
Confirma y persiste atómicamente una salida grupal (`expenses` con `expense_type = "group"`), sus `expense_participants` (con `display_name_snapshot`, `paid_amount`, `share_amount`) y todas las `debts` (`status = "open"`) resultantes del motor de liquidación. Requiere CSRF same-origin.

- **Body:** mismo esquema que `POST /api/expenses/group/preview`.
- **201 Created:** `GroupOutingDetailResponse` (incluye `participants[]`, `debts[]` y `can_cancel_expense`).
- Las deudas generadas se integran directamente con `/api/dashboard`, `/api/debts/{id}`, `/api/history` y el flujo de abonos y doble confirmación.
- La cancelación lógica se realiza mediante `POST /api/expenses/{expense_id}/cancel` (solo creador o `admin`, únicamente si ninguna deuda asociada tiene abonos `pending` o `confirmed`).

### `GET /api/expenses/group`
Lista el historial de salidas grupales en las que participa el usuario autenticado (incluyendo participaciones heredadas tras vincular un invitado), ordenadas por fecha descendente.

- **Query params opcionales:** `status` (`posted | cancelled`).
- **200 OK:** `{"items": [GroupOutingSummary...], "total": 1}`.

### `GET /api/expenses/group/{expense_id}`
Devuelve el detalle completo de una salida grupal (`participants`, aportes, cuotas, balances y deudas generadas con indicador `is_involving_me`).

- **200 OK:** `GroupOutingDetailResponse`.
- **404 Not Found:** salida inexistente, gasto no grupal o tercero no participante (aislamiento estricto de privacidad).

---

## Estadísticas personales

### `GET /api/stats`
Devuelve las estadísticas personales del usuario autenticado con aislamiento estricto (nunca incluye datos de terceros; excluye gastos `cancelled` y solo suma abonos `confirmed`).

- **Query params opcionales:** `date_from` (`YYYY-MM-DD`), `date_to` (`YYYY-MM-DD`).
- **200 OK:**
  ```json
  {
    "currency": "USD",
    "date_from": null,
    "date_to": null,
    "owed_to_me_total": "65.00",
    "i_owe_total": "12.00",
    "net_balance": "53.00",
    "confirmed_payments_received": "10.00",
    "confirmed_payments_sent": "0.00",
    "confirmed_payments_total": "10.00",
    "pending_payments_count": 0,
    "total_paid_amount": "100.00",
    "total_personal_share": "37.00",
    "group_outings_count": 1,
    "individual_expenses_count": 1,
    "monthly_spending": [
      {"month": "2026-11", "personal_share": "25.00", "paid_amount": "100.00", "expenses_count": 1}
    ],
    "top_counterparties": [
      {"person_key": "user:uuid", "display_name": "Sofía", "is_guest_unlinked": false, "interactions_count": 2, "open_owed_to_me": "25.00", "open_i_owe": "12.00"}
    ],
    "people_balances": [ /* PersonBalanceSummary[] */ ]
  }
  ```
- **Regla clave:** distingue entre `total_paid_amount` (lo desembolsado por el usuario) y `total_personal_share` (su cuota personal real).
- **401 Unauthorized:** sin sesión válida.

---

## Cuadre bilateral de cuentas / Compensación (`/api/offsets`)

> Permite compensar deudas cruzadas entre dos personas sin transferencias dobles, aplicando orden FIFO con selección opcional de deudas y doble confirmación obligatoria entre usuarios registrados (`account_offsets` + abonos espejo en `payments` con `payment_method = "offset"` y `offset_id`).

### `GET /api/offsets/candidates`
Lista contrapartes con las que el usuario autenticado tiene deudas abiertas con cupo disponible en ambos sentidos (`owed_to_me > 0` y `i_owe > 0`), ordenando las deudas de cada lado por antigüedad (FIFO).

### `POST /api/offsets/preview`
Calcula la asignación FIFO exacta y el estado Antes → Después de cada deuda **sin persistir datos**.

- **Body:** `{"counterparty_kind": "user", "counterparty_id": "uuid", "owed_to_me_debt_ids": [...], "i_owe_debt_ids": [...]}` (las listas de IDs son opcionales; si se omiten, usa todas las deudas abiertas disponibles).
- **200 OK:** `OffsetPreviewResponse` con `offset_amount`, `owed_to_me_allocations[]`, `i_owe_allocations[]`, `summary_before` y `summary_after`.

### `POST /api/offsets`
Crea atómicamente una propuesta de cuadre bloqueando todas las deudas involucradas en orden determinista (`FOR UPDATE`). Requiere CSRF same-origin.

- **Usuario registrado:** crea `account_offsets` en estado `pending` y abonos espejo `pending` (`payment_method = "offset"`) reservando cupo sin descontar saldos todavía.
- **Invitado sin cuenta:** aplica el cuadre inmediatamente en estado `confirmed` con trazabilidad del usuario registrado.
- **201 Created:** `OffsetDetailResponse`.

### `GET /api/offsets` y `GET /api/offsets/pending-confirmations`
- `GET /api/offsets`: historial propio de cuadres con desglose de ambos lados desde la perspectiva del usuario autenticado.
- `GET /api/offsets/pending-confirmations`: cuadres `pending` que esperan confirmación del usuario autenticado, incluyendo `summary_before` y `summary_after` calculados desde la perspectiva del receptor para mostrar cómo quedarán sus saldos si confirma.

### `POST /api/offsets/{offset_id}/confirm`, `/reject` y `/cancel`
- `confirm` (solo contraparte): confirma atómicamente todos los abonos espejo, actualiza saldos y marca como `settled` las deudas que llegan a `0.00`.
- `reject` (solo contraparte): rechaza el cuadre y libera el cupo reservado en todas las deudas.
- `cancel` (solo proponente): retira una propuesta `pending` liberando el cupo reservado.
- Los abonos individuales que pertenecen a un cuadre (`offset_id IS NOT NULL`) responden `409 Conflict` si se intentan confirmar/rechazar por separado en `/api/payments/{id}/*`.

---

## Gastos recurrentes — Plantillas para borradores

> Las plantillas son privadas por usuario (`created_by == current_user.id`) y nunca crean deudas automáticamente: sirven para precargar un borrador revisable en `/expenses/new?template=<id>`.

### `GET /api/recurring` y `GET /api/recurring/{template_id}`
Lista o consulta las plantillas recurrentes del usuario autenticado (`404` ante terceros).

### `POST /api/recurring` *(CSRF same-origin)*
Crea una plantilla recurrente (`individual` o `group`, frecuencia `weekly | biweekly | monthly | custom`, `next_due_date` opcional y `template_data` validado). Devuelve `201 Created`.

### `PATCH /api/recurring/{template_id}` y `DELETE /api/recurring/{template_id}` *(CSRF same-origin)*
Actualiza (incluyendo pausar/activar `is_active`) o elimina una plantilla propia sin afectar gastos ni deudas reales ya publicadas.

### `POST /api/recurring/{template_id}/mark-used` *(CSRF same-origin)*
Actualiza `last_used_at` y avanza `next_due_date` según la frecuencia (`weekly +7d`, `biweekly +14d`, `monthly +1 mes` con ajuste de fin de mes) cuando el usuario publica el borrador.
