# Infraestructura de Balanz

## Desarrollo local — PostgreSQL con Docker Compose

PostgreSQL corre en un contenedor Docker (`postgres:16-alpine`) con volumen persistente (`balanz_pgdata`), healthcheck automático y puerto expuesto únicamente en `127.0.0.1`. Esto permite desarrollar y correr pruebas sin consumir cuota de Neon Free.

### Requisitos previos
1. Docker Desktop en ejecución.
2. Archivo `.env` en la raíz del proyecto (copiado desde `.env.example`).

### Comandos principales (desde la raíz del repositorio)

```powershell
# Levantar PostgreSQL en segundo plano
docker compose --env-file .env -f infra/docker/docker-compose.yml up -d

# Verificar estado y healthcheck
docker compose --env-file .env -f infra/docker/docker-compose.yml ps

# Probar conexión con psql dentro del contenedor
docker compose --env-file .env -f infra/docker/docker-compose.yml exec postgres psql -U balanz -d balanz_dev -c "SELECT version(), current_database(), current_user;"

# Ver logs
docker compose --env-file .env -f infra/docker/docker-compose.yml logs -f postgres

# Detener (conservando los datos en el volumen)
docker compose --env-file .env -f infra/docker/docker-compose.yml down

# Reiniciar borrando todos los datos locales (uso destructivo solo en local)
docker compose --env-file .env -f infra/docker/docker-compose.yml down -v
```

> Si el puerto `5432` está ocupado por otro PostgreSQL local, cambia `POSTGRES_PORT` y el puerto en `DATABASE_URL` / `DATABASE_DIRECT_URL` dentro de tu `.env` local.

## Despliegue remoto (Vercel Hobby + Neon Free)

- Angular SPA y FastAPI (`/api/*`) se despliegan bajo topología **same-origin** en Vercel.
- La configuración exacta de Vercel se definirá y validará con un despliegue mínimo en la **Tarea 0.5**, siguiendo las convenciones vigentes del runtime Python y evitando archivos JSON innecesarios si el framework se detecta automáticamente.
