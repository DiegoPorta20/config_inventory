# Despliegue de config_inventory

config_inventory es un solo contenedor (API NestJS que también sirve la web Angular) más su propia base
MySQL `config_inventory`. No comparte base de datos con inventory; solo se hablan por HTTP con dos
claves compartidas (ver [Claves compartidas con inventory](#claves-compartidas-con-inventory)).

## Requisitos

- Un servidor Linux con Docker Engine 24+ y el plugin Docker Compose v2.
- Un dominio (por ejemplo `config.midominio.com`) apuntando al servidor, con los puertos 80 y 443
  abiertos, para el proxy inverso con HTTPS.
- Acceso de red desde el contenedor `app` a la API de inventory (`INVENTORY_URL`) y desde inventory a
  este servicio (`CONFIG_SERVICE_URL` en inventory).
- Para desarrollo sin Docker: Node 22+, pnpm 11 (`corepack enable`) y un MySQL 8.4.

## Variables de entorno

Compose lee el archivo `.env` de la raíz (se crea con `cp .env.example .env`). Si falta una variable
obligatoria, `docker compose` se detiene con un mensaje que indica cuál. Eso también ocurre con
`docker compose up -d mysql`, porque Compose valida todo el archivo aunque el servicio `app` no se
levante.

| Variable | Obligatoria | Por defecto | Descripción |
| --- | --- | --- | --- |
| `NODE_ENV` | no | `development` | En el contenedor es siempre `production`. |
| `PORT` | no | `3100` | Puerto interno de la API. El contenedor usa `3100`. |
| `DATABASE_URL` | sí (fuera de Docker) | n/d | Cadena `mysql://usuario:clave@host:puerto/base`. En el perfil `app` Compose la arma con `MYSQL_*`. |
| `JWT_ACCESS_SECRET` | sí | n/d | Firma los tokens de acceso. Mínimo 32 caracteres. |
| `JWT_REFRESH_SECRET` | sí | n/d | Firma los tokens de refresco. Mínimo 32 caracteres y distinto del anterior. |
| `JWT_ACCESS_TTL_SECONDS` | no | `900` | Vida del token de acceso (15 min). |
| `JWT_REFRESH_TTL_SECONDS` | no | `604800` | Vida del token de refresco (7 días). |
| `COOKIE_SECURE` | sí en `app` | `false` | `true` cuando el sitio se sirve por HTTPS (staging y producción). |
| `RUN_MIGRATIONS` | no | `false` | Aplica migraciones al arrancar. La imagen y Compose lo fijan en `true`. |
| `WEB_DIST_DIR` | no | `apps/web/dist/browser` | Carpeta de la web compilada. No hace falta tocarla con la imagen. |
| `BUSINESS_TIMEZONE` | no | `America/Lima` | Zona horaria IANA que decide qué día es "hoy" para vencimientos, días de gracia y pagos. |
| `TZ` | no | `America/Lima` (en Compose) | Zona horaria del proceso (logs y fechas). |
| `TRUST_PROXY` | no | `0` | Cantidad de proxies delante de la app. Con Caddy o nginx en el mismo servidor: `1`. |
| `SERVICE_API_KEY` | sí | n/d | Clave que inventory envía para leer perfiles de empresa. Mínimo 32 caracteres. |
| `INVENTORY_URL` | sí | n/d | URL de la API de inventory, alcanzable desde el contenedor (no `localhost`). |
| `INVENTORY_INTERNAL_KEY` | sí | n/d | Clave que esta app envía a `/api/internal/*` de inventory. Mínimo 32 caracteres. |
| `SUPER_ADMIN_EMAIL` | solo al sembrar | n/d | Correo del super administrador. |
| `SUPER_ADMIN_PASSWORD` | solo al sembrar | n/d | Contraseña inicial (mínimo 8 caracteres). Cámbiala tras el primer ingreso. |
| `SUPER_ADMIN_NAME` | no | `Super administrator` | Nombre visible. |
| `MYSQL_ROOT_PASSWORD` | sí en producción | `root` | Contraseña de root de MySQL. Solo se aplica al crear el volumen por primera vez. |
| `MYSQL_DATABASE` | no | `config_inventory` | Base que crea el contenedor MySQL. |
| `MYSQL_USER` | no | `config_inventory` | Usuario con el que se conecta la app. |
| `MYSQL_PASSWORD` | sí | `config_inventory` en `mysql`, sin valor en `app` | Contraseña de ese usuario. Usa hexadecimal para que sea válida dentro de la URL. |
| `MYSQL_HOST_PORT` | no | `3307` | Puerto del host (solo `127.0.0.1`) para MySQL. |
| `APP_PORT` | no | `3100` | Puerto del host (solo `127.0.0.1`) para la app. |
| `TEST_DATABASE_URL` | solo pruebas e2e | `mysql://root:root@localhost:3307/config_inventory_test` | La base debe terminar en `_test`; se borra y se recrea en cada ejecución. |

Generar un secreto o clave de 96 caracteres:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Generar una contraseña de MySQL (48 caracteres hexadecimales):

```bash
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
```

Cada secreto y cada clave debe ser un valor distinto.

## Compilar y levantar con Compose

```bash
cp .env.example .env
# Edita .env: secretos, claves, MYSQL_*, COOKIE_SECURE, TRUST_PROXY, INVENTORY_URL.
docker compose --profile app up -d --build
docker compose ps
docker compose logs -f app
```

- Sin `--profile app` solo se levanta MySQL (flujo de desarrollo: `docker compose up -d mysql` y luego
  `pnpm dev`). MySQL se publica en `127.0.0.1:3307`, para no chocar con el MySQL de inventory, que usa
  el 3306. Ambos proyectos pueden correr a la vez; sus contenedores
  (`config-inventory-mysql`, `config-inventory-app`) y su volumen (`config-inventory-mysql-data`) tienen
  nombres propios.
- Si prefieres un solo servidor MySQL en desarrollo, crea la base `config_inventory` en el MySQL de
  inventory, apunta `DATABASE_URL` (y `TEST_DATABASE_URL`) a su puerto 3306 y no levantes el `mysql` de
  este proyecto.
- La app queda en `127.0.0.1:3100`. No la publiques directamente en internet: ponla detrás del proxy
  con HTTPS de la sección siguiente.
- Para actualizar: `git pull && docker compose --profile app up -d --build`. Las migraciones pendientes
  se aplican solas al arrancar.
- Para apagar todo: `docker compose --profile app --profile tools down`. El volumen no se borra
  (no uses `-v` salvo que quieras perder la base).

La imagen (`Dockerfile`) tiene tres etapas: `build` (compila web y API), `tools` (el código con
dependencias de desarrollo, solo para la siembra) y `runtime` (la imagen que corre, con
dependencias de producción, usuario `node` y `HEALTHCHECK`). `docker build .` produce `runtime`.

## Primer arranque

1. **Migraciones.** Se aplican al arrancar el contenedor `app` (`RUN_MIGRATIONS=true`). Confirma en
   `docker compose logs app` el mensaje `Database migrations applied`.
2. **Super administrador y empresa 1.** Con `SUPER_ADMIN_EMAIL` y `SUPER_ADMIN_PASSWORD` en `.env`:

   ```bash
   docker compose --profile tools run --rm seed
   ```

   El comando es idempotente. Crea el super administrador y la empresa `wyminer` con id 1, que es la
   empresa que existía antes del multi-empresa en inventory. Después del primer ingreso cambia la
   contraseña desde "Mi cuenta" y borra `SUPER_ADMIN_PASSWORD` de `.env`.
3. **Ingresar.** Abre `https://config.midominio.com` (o `http://127.0.0.1:3100` en una prueba local con
   `COOKIE_SECURE=false`) e inicia sesión con el super administrador.
4. **Crear la empresa y su primer administrador.** En "Empresas" usa "Nueva empresa" (nombre y `slug`;
   el `slug` es lo que inventory usa para pedir su configuración). Completa marca, módulos y permisos, y
   en la pestaña de usuarios crea el primer administrador. Esa acción llama a
   `POST {INVENTORY_URL}/api/internal/companies/:id/admins`, así que inventory debe estar en línea y con
   la misma clave interna.
5. **Plan y suscripción.** Asigna un plan o un periodo de prueba y registra el primer pago (ver
   "Suscripciones y planes" en el [README](../README.md)). Una empresa vencida y fuera de su gracia aparece
   como suspendida para inventory.

El `id` de cada empresa es el `company_id` que inventory guarda. No reutilices ni renumeres ids, y no
borres la base sin un respaldo.

## HTTPS con un proxy inverso (Caddy)

Caddy obtiene y renueva el certificado de Let's Encrypt solo. Instálalo en el servidor y usa este
`Caddyfile` mínimo:

```caddyfile
config.midominio.com {
	encode zstd gzip
	reverse_proxy 127.0.0.1:3100
}
```

```bash
sudo systemctl reload caddy
```

Luego en `.env`:

```
COOKIE_SECURE=true
TRUST_PROXY=1
```

y recrea la app: `docker compose --profile app up -d`. `COOKIE_SECURE=true` marca las cookies de sesión
como seguras: el navegador solo las envía por HTTPS. Con `false` funcionarían también por HTTP, pero
no deben viajar sin cifrar. `TRUST_PROXY=1` hace que la app lea la IP real del cliente que Caddy envía en
`X-Forwarded-For`; sin él, todas las peticiones parecen venir del proxy. Con el valor en `1` solo debe
haber un proxy delante, y el puerto de la app no debe ser accesible desde fuera (por eso se publica en
`127.0.0.1`). Si usas nginx, el equivalente es `proxy_pass http://127.0.0.1:3100;` con las cabeceras
`X-Forwarded-For` y `X-Forwarded-Proto`.

## Claves compartidas con inventory

Hay dos claves, una por sentido de la comunicación. Deben ser iguales en ambos lados, y cada una es
distinta de la otra.

| Valor en config_inventory | Debe ser igual a (inventory) | Para qué sirve |
| --- | --- | --- |
| `SERVICE_API_KEY` | `CONFIG_SERVICE_KEY` | inventory la envía en `x-service-key` al pedir `GET /api/service/companies/by-slug/:slug`. |
| `INVENTORY_INTERNAL_KEY` | `INTERNAL_API_KEY` | config_inventory la envía en `x-service-key` al llamar a `/api/internal/*` de inventory. |
| `INVENTORY_URL` | URL pública o interna de la API de inventory | Destino de esas llamadas. |
| URL pública o interna de config_inventory | `CONFIG_SERVICE_URL` | Destino de las consultas de inventory. |

Los `JWT_*` no se comparten: cada aplicación tiene los suyos, y las cookies de este proyecto se llaman
`config_*` para no chocar con las de inventory.

## Respaldos

El servicio de respaldo de inventory solo cubre la base de inventory. La base `config_inventory`
(empresas, planes, pagos, logos y favicons, que se guardan dentro de la base) se respalda aparte.
Ejecuta esto en el servidor, desde la carpeta del proyecto, en bash:

```bash
# Respaldo comprimido
docker compose exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysqldump -uroot --single-transaction --routines --default-character-set=utf8mb4 "$MYSQL_DATABASE"' | gzip > "config_inventory_$(date +%F).sql.gz"

# Restauración sobre la base existente
gunzip -c config_inventory_2025-01-31.sql.gz | docker compose exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot --default-character-set=utf8mb4 "$MYSQL_DATABASE"'
```

- Programa el respaldo con `cron` (en un crontab hay que escribir `\%` en lugar de `%`) y copia los
  archivos fuera del servidor.
- Haz los respaldos de config_inventory e inventory a la misma hora. Los `company_id` de inventory
  deben seguir existiendo aquí.
- Prueba la restauración en una base vacía de staging antes de necesitarla.
- En Windows PowerShell 5 el operador `>` re-codifica el texto y daña el volcado. Haz los respaldos
  en el servidor Linux (o en WSL).

## Lista de verificación

**Staging**

- Base, volumen y claves propios; ningún secreto igual al de producción.
- Una instancia de inventory de staging cuyo `CONFIG_SERVICE_URL` apunte a este staging, y viceversa.
  Nunca mezcles staging con producción.
- HTTPS con su propio dominio y `COOKIE_SECURE=true`. Con HTTP puro, `COOKIE_SECURE=false`.
- Datos de prueba. Para probar vencimientos, registra pagos con fecha pasada o cambia `validUntil`.

**Producción**

- `.env` con permisos `600`, fuera de git, con secretos y claves generados (no los `change-me-*`).
- `MYSQL_ROOT_PASSWORD` y `MYSQL_PASSWORD` cambiados antes de crear el volumen. Compose no impide que
  `MYSQL_ROOT_PASSWORD` quede en `root`; revísalo a mano.
- `COOKIE_SECURE=true`, `TRUST_PROXY=1`, `BUSINESS_TIMEZONE` y `TZ` correctos.
- Firewall: solo 80 y 443 hacia afuera. MySQL (`127.0.0.1:3307`) y la app (`127.0.0.1:3100`) no
  son accesibles desde internet. Si no necesitas MySQL desde el host, quita su `ports` en
  `docker-compose.yml`.
- `SUPER_ADMIN_PASSWORD` cambiada desde "Mi cuenta" y retirada de `.env`.
- Respaldo automático funcionando y una restauración probada.
- Monitoreo de `/api/health` activo (ver abajo).
- Las claves compartidas coinciden con inventory y la empresa 1 existe.

## Rotación de claves

- **`SERVICE_API_KEY` / `INVENTORY_INTERNAL_KEY`.** Genera la clave nueva, cámbiala en inventory
  (`CONFIG_SERVICE_KEY` o `INTERNAL_API_KEY`) y en este `.env`, y reinicia ambos servicios lo más
  junto posible: `docker compose --profile app up -d`. Entre un reinicio y el otro las llamadas
  responden 401. Hazlo fuera de horario.
- **`JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET`.** Cámbialos en `.env` y recrea la app. Todas las sesiones
  se cierran y el super administrador debe volver a ingresar.
- **Contraseña de MySQL.** `MYSQL_PASSWORD` y `MYSQL_ROOT_PASSWORD` solo se leen al crear el volumen. Para
  cambiarlas en una base existente:

  ```bash
  docker compose exec mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot -e "ALTER USER \"config_inventory\"@\"%\" IDENTIFIED BY \"NUEVA_CLAVE\"; ALTER USER \"root\"@\"%\" IDENTIFIED BY \"NUEVA_ROOT\"; ALTER USER \"root\"@\"localhost\" IDENTIFIED BY \"NUEVA_ROOT\";"'
  ```

  Luego actualiza `.env` con los mismos valores y ejecuta `docker compose --profile app up -d`. Cambia
  `config_inventory` por tu `MYSQL_USER` si usas otro nombre.
- Después de rotar, comprueba `/api/health` y que inventory carga el perfil de una empresa.

## Salud y monitoreo

- `GET /api/health` es público y responde `{"status":"ok"}` tras ejecutar `SELECT 1` contra MySQL. Si la
  base no responde, devuelve error.
- La imagen incluye un `HEALTHCHECK` que consulta ese endpoint cada 30 s. Estado:
  `docker inspect --format '{{.State.Health.Status}}' config-inventory-app` o `docker compose ps`.
- Registra un monitor externo (UptimeRobot, Better Stack u otro) sobre
  `https://config.midominio.com/api/health` con alerta por correo.
- Logs: `docker compose logs -f app`. Busca `Database migrations applied` al arrancar,
  `Suspended N company(ies)...` cuando el trabajo por hora suspende empresas vencidas, y
  `Expiry check failed` si ese trabajo falla.
- La suspensión por vencimiento corre al arrancar y cada hora. Aun así, el perfil que recibe inventory ya
  marca como suspendida a una empresa vencida y fuera de su gracia, sin esperar al trabajo.
- Vigila el espacio en disco del volumen `config-inventory-mysql-data` y los reinicios del contenedor
  (`docker compose ps` muestra `restarting`).
