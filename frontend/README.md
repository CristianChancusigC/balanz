# Balanz — Frontend

Interfaz web *mobile-first* de **Balanz**, construida con **Angular 21** (componentes *standalone* y **Signals**), **Tailwind CSS v4** y pruebas unitarias con **Vitest**.

---

## Estructura principal

```text
frontend/
├── public/                 # Logo oficial de Balanz, favicons, iconos móviles y manifest.webmanifest
├── proxy.conf.json         # Proxy local de /api/* hacia http://127.0.0.1:8000
└── src/
    ├── styles.css          # Variables CSS globales de paleta (modo claro y modo oscuro)
    └── app/
        ├── core/           # Modelos, servicios HTTP, guards de ruta, tema y privacidad
        ├── shared/         # Layout responsive (sidebar + barra móvil + menú "Más"), pipes y directivas
        └── features/
            ├── auth/       # Inicio de sesión
            ├── dashboard/  # Resumen de saldos, balance por persona y deudas abiertas
            ├── expenses/   # Registro de gastos individuales/grupales y detalle de salidas
            ├── debts/      # Detalle de deuda, registro y confirmación/rechazo de abonos
            ├── history/    # Historial paginado de movimientos con filtros
            ├── stats/      # Estadísticas personales mensuales (pagado vs. consumo real)
            ├── offsets/    # Cuadre bilateral de cuentas con vista previa FIFO
            ├── recurring/  # Plantillas de gastos recurrentes
            ├── calculator/ # Calculadora privada local (sin persistencia remota)
            ├── profile/    # Datos de cuenta, tema claro/oscuro, privacidad y cambio de contraseña
            └── admin/      # Gestión de cuentas (Admin/Gestor) y vinculación de invitados
```

---

## Personalización visual y privacidad

- **Temas claro y oscuro:** toda la paleta de colores se controla mediante variables CSS globales en `src/styles.css` (`:root` y `[data-theme="dark"]`) gestionadas por `ThemeService`. Para ajustar los colores de la aplicación basta con editar esas variables.
- **Modo privacidad de saldos:** `PrivacyService` permite ocultar los totales de cuánto debes y cuánto te deben como `USD ****.**` desde el dashboard o el perfil, manteniendo visibles los movimientos individuales.
- **Identidad de marca:** los iconos del navegador, accesos móviles (`apple-touch-icon`, `icon-192`, `icon-512`), `logo.svg` y `manifest.webmanifest` viven en `public/`.

---

## Comandos principales

Ejecutar desde la carpeta `frontend/`:

```powershell
# Instalar dependencias
npm install

# Servidor de desarrollo en http://localhost:4200 (con proxy /api -> http://127.0.0.1:8000)
npm start

# Compilar bundle de producción (salida en dist/balanz-frontend/browser)
npm run build

# Ejecutar suite de pruebas unitarias (Vitest)
npm test -- --watch=false
```

> El frontend consume la API usando rutas relativas (`/api/*`) y cookies `HttpOnly` *same-origin*, sin almacenar tokens en `localStorage` ni `sessionStorage`.
