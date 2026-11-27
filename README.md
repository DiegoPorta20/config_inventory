# config_inventory

Back office interno para configurar las empresas que usan la aplicación de inventario (`../inventory`
web y `../inventory_mobile`). Solo el super administrador puede iniciar sesión aquí.

Por empresa se define: nombre, logo y colores, módulos activos, permisos del personal, límite de
usuarios, y se crea su primer administrador en inventory.

Monolito: API NestJS + web Angular en un solo despliegue, con su propia base de datos MySQL
(`config_inventory`), separada de la de inventory.

## Primeros pasos

```
docker compose up -d mysql   # MySQL en 127.0.0.1:3307 (inventory usa el 3306)
pnpm install
cp .env.example .env     # completa DATABASE_URL, claves y SUPER_ADMIN_*
pnpm db:migrate
pnpm db:seed             # super admin + la empresa 'wyminer' (id 1)
pnpm dev                 # api :3100 + web :4200
```

`docker compose` lee `.env` y exige las variables `MYSQL_PASSWORD`, `JWT_*`, `COOKIE_SECURE`,
`SERVICE_API_KEY`, `INVENTORY_URL` e `INVENTORY_INTERNAL_KEY`, incluso para levantar solo MySQL. El
`.env.example` trae todas con valores de desarrollo. Si ya tenías un `.env`, agrega `MYSQL_PASSWORD` y
cambia el puerto de `DATABASE_URL` a `3307`.

En PowerShell usa `pnpm.cmd` si la ejecución de scripts está bloqueada.

## Cómo se conecta con inventory

- inventory pide la configuración de cada empresa a `GET /api/service/companies/by-slug/:slug`
  (cabecera `x-service-key` = `SERVICE_API_KEY`, que en inventory es `CONFIG_SERVICE_KEY`).
- Este proyecto crea el primer administrador de una empresa llamando a
  `POST {INVENTORY_URL}/api/internal/companies/:id/admins`
  (cabecera `x-service-key` = `INVENTORY_INTERNAL_KEY`, que en inventory es `INTERNAL_API_KEY`).
- El `id` de cada empresa aquí es el `company_id` que inventory guarda en sus tablas. La empresa que
  ya existía antes del multi-empresa debe seguir siendo la de id 1 (`pnpm db:seed` la crea).

## Suscripciones y planes

Cada empresa tiene una suscripción que decide si puede usar inventory y con qué límites.

- **Planes.** Un plan tiene nombre, precio mensual en soles y los límites `maxUsers` y `maxProducts`.
  Un límite vacío significa ilimitado. Los límites del plan se aplican solos; si el super administrador
  fija un límite propio en la empresa, ese valor manda sobre el del plan.
- **Prueba.** Una empresa puede estar en periodo de prueba (`isTrial`). Mientras dure, su estado es
  `TRIAL`. El primer pago registrado termina la prueba.
- **Vencimiento y gracia.** `validUntil` es el último día pagado y `graceDays` los días extra de
  tolerancia (5 por defecto). La empresa sigue activa hasta `validUntil + graceDays`; ese último día es
  `graceUntil`. Sin `validUntil` la suscripción no vence. Los días se calculan en la zona horaria
  `BUSINESS_TIMEZONE` (`America/Lima` por defecto).
- **Pagos.** Registrar un pago (`POST /api/companies/:id/payments`, con monto, método y `periodMonths`)
  extiende `validUntil`. El periodo nuevo empieza en la fecha más tardía entre hoy y el `validUntil`
  actual: pagar antes no pierde días y pagar tarde no retrocede la fecha.
- **Suspensión automática.** Al pasar `graceUntil`, la empresa queda suspendida. Un trabajo corre al
  arrancar y cada hora para guardar esa suspensión, y el perfil que recibe inventory ya la marca como
  suspendida aunque el trabajo no haya corrido.
- **Reactivación por pago.** Un pago reactiva la empresa si fue suspendida por vencimiento. Una
  suspensión manual del super administrador no se levanta con un pago.

`GET /api/service/companies/by-slug/:slug` devuelve, además de lo anterior:

- `config.limits.maxProducts` (junto a `maxUsers`): el límite ya resuelto entre plan y ajuste propio,
  o `null` si es ilimitado.
- `subscription` en el nivel superior, con `planName`, `isTrial`, `validUntil` y `graceUntil`.

## Pruebas

```
pnpm test                                   # pruebas unitarias de api y web
pnpm --filter @config-inventory/api test:e2e   # pruebas e2e de la API
```

Las pruebas e2e necesitan MySQL (`docker compose up -d mysql`) y leen `TEST_DATABASE_URL`
(por defecto `mysql://root:root@localhost:3307/config_inventory_test`). Esa base se borra y se vuelve
a crear en cada ejecución, por eso su nombre debe terminar en `_test`: con otro nombre la ejecución se
cancela.

También corren en GitHub Actions (`.github/workflows/ci.yml`) con un servicio `mysql:8.4`, junto con
lint, typecheck y build, y una compilación de la imagen Docker.

## Despliegue

Con Docker: `docker compose --profile app up -d --build` levanta MySQL y la app (la API sirve también la
web, en `127.0.0.1:3100`). La guía completa, en [docs/deployment.md](docs/deployment.md), cubre variables
de entorno, primer arranque, HTTPS con un proxy inverso, claves compartidas con inventory, respaldos,
rotación de claves y monitoreo.
