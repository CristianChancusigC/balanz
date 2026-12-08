# Infraestructura de Balanz

## Desarrollo local

- `docker/docker-compose.yml` (Tarea 0.2): levanta PostgreSQL local para desarrollo y pruebas automatizadas sin consumir cuota de Neon Free.
- FastAPI se ejecuta localmente con Uvicorn y Angular con `ng serve` usando `proxy.conf.json` para redirigir `/api/*`.

## Despliegue remoto (Vercel Hobby + Neon Free)

- Angular SPA y FastAPI (`/api/*`) se despliegan bajo topología **same-origin** en Vercel.
- La configuración exacta de Vercel se definirá y validará con un despliegue mínimo en la **Tarea 0.5**, siguiendo las convenciones vigentes del runtime Python y evitando archivos JSON innecesarios si el framework se detecta automáticamente.
