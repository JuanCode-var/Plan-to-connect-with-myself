# Desplegar Dr. Axón como beta pública

Dos caminos documentados acá, elegí uno:

- **AWS Amplify + Render** (abajo): 100% gratis para arrancar, deploy
  automático en cada push a `main`, sin servidor que mantener vos mismo.
- **VPS + Docker** (más abajo, "Opción 2"): control total, ~$6-7/mes, requiere
  mantener el servidor vos mismo (updates de SO, Docker, etc.).

## Opción 1: AWS Amplify (web) + Render (api) — gratis

Amplify Hosting sirve sitios estáticos/SSR, pero **no** mantiene corriendo un
servidor Express con Prisma+Turso 24/7 — por eso el front (`apps/web`, un
build de Vite) va en Amplify, y la API (`apps/api`) va en Render, que sí
corre contenedores Docker persistentes y tiene free tier.

### 1. apps/api en Render

1. [render.com](https://render.com) → New → Web Service → conectar el mismo
   repo de GitHub.
2. **Root Directory**: dejar vacío (la raíz del repo) — el `Dockerfile` de
   `apps/api` asume ese contexto para ver los 3 `package.json` del workspace
   (ver comentario en `apps/api/Dockerfile`).
3. **Dockerfile Path**: `apps/api/Dockerfile`.
4. **Environment Variables** (Settings → Environment):
   - `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` — las mismas credenciales de
     Turso que usás en local (`apps/api/.env`).
   - `SESSION_SECRET` — uno nuevo y propio, NUNCA el default de
     `apps/api/src/lib/session.ts`. Generar uno con
     `openssl rand -hex 32` o similar.
   - `APP_URL` — la URL pública del front en Amplify (paso siguiente), para
     que los links de "olvidé mi contraseña" apunten al lugar correcto.
   - `RESEND_API_KEY`/`RESEND_FROM_ADDRESS` — opcionales, solo si querés
     emails reales de recuperación de contraseña (ver `.env.example`).
   - `ANTHROPIC_API_KEY` — opcional, solo si ya tenés key para la fase 3 del
     agente de Insights.
   - **No** definir `PORT`: Render lo inyecta solo y el código ya lo lee
     (`process.env.PORT`, ver `apps/api/src/server.ts`).
5. Deploy. Anotá la URL que te da Render (algo como
   `https://dr-axon-api.onrender.com`) — la necesitás en el paso 2.

Nota: en el plan free de Render, el servicio se "duerme" tras ~15 min sin
tráfico y el primer pedido después tarda unos segundos en despertar. Para una
beta de uso personal no suele ser un problema.

### 2. apps/web en AWS Amplify

1. **Create app → Continue with GitHub** → elegir el repo y la rama `main`.
2. **Root directory**: dejar en `./` (la raíz del repo).
3. **Framework**: se autodetecta como Vite — dejarlo así.
4. **Customize build settings** (dentro de "Optional settings"): la consola
   nueva de Amplify (Gen 2/3, probado en diciembre 2026) **no** lee el
   `amplify.yml` de la raíz del repo — precarga un build spec genérico de
   Vite de un solo paquete que no sirve para este monorepo. Hay que
   sobrescribir a mano:
   - **Install command**: `npm ci`
   - **Build command**: `npm run build --workspace apps/web`
   - **Output directory**: `apps/web/dist`
5. **Environment variables** (ahí mismo o después en App settings):
   - `VITE_API_URL` = `https://<tu-servicio>.onrender.com/api` (la URL de
     Render del paso anterior + `/api` al final — ver
     `apps/web/src/api/client.ts`). **No** marcarla como "Secret" — Vite la
     incrusta en el JS public de todos modos, y marcarla como secreta puede
     hacer que no llegue al build.
6. **Create and deploy**.

No hace falta ninguna regla de rewrite/redirect para que las rutas de React
Router no den 404 al refrescar: el front usa `HashRouter` (ver
`apps/web/src/main.tsx`) específicamente porque esta consola de Amplify no
expone un panel de "Rewrites and redirects" en ningún lado (se buscó en
Settings, Domains y el buscador global de la consola, sin resultado) y el
archivo `_redirects` estilo Netlify tampoco lo lee Amplify Hosting. Con
HashRouter las URLs internas se ven con un `#` (ej. `.../#/tracker`) y el
navegador nunca le pide esa ruta al servidor, así que no depende de ninguna
configuración de hosting.

**Actualizar**: cada `git push` a la rama conectada dispara un deploy nuevo
en ambos lados automáticamente — no hace falta repetir estos pasos.

## Opción 2: VPS + Docker

Para llevar la app del `docker compose up` local (ver "Correrlo con Docker"
en `README.md`) a un servidor propio con dominio y HTTPS. Son pasos
manuales, pensados para hacerse una sola vez (y repetirse cada vez que haga
falta actualizar el servidor).

### Antes de arrancar

- Confirmar que `apps/api/.env` tiene un `SESSION_SECRET` propio (no el
  default del código) y las credenciales reales de Turso
  (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`) — nunca se sube al repo.
- Tener a mano una tarjeta para pagar el VPS y el dominio (ver precios más
  abajo).

### Paso a paso

#### 1. Comprar un dominio

Sin dominio no hay HTTPS creíble para algo público. Recomendado: **Cloudflare
Registrar** — vende al precio de mayorista, sin margen, y ya incluye WHOIS
privado y DNSSEC gratis.

#### 2. Crear el VPS

Hetzner o DigitalOcean (ver comparación de precios abajo). Elegir el tamaño
mínimo que aguante los 2 contenedores con margen — el de 512 MB de RAM queda
muy justo, conviene arrancar con 1 GB o más.

Al crear el servidor:
- Sistema operativo: Ubuntu LTS (22.04 o 24.04).
- Login por **clave SSH**, no por contraseña.

#### 3. Instalar Docker en el servidor

Conectado por SSH al VPS recién creado:

```bash
curl -fsSL https://get.docker.com | sh
```

(Instala Docker Engine + el plugin de `docker compose`, documentado en
[docs.docker.com](https://docs.docker.com/engine/install/).)

#### 4. Subir el proyecto al servidor

```bash
git clone <url-del-repo> dr-axon
cd dr-axon
```

Crear `apps/api/.env` a mano en el servidor (no se clona con el repo, está
gitignoreado) con las mismas 4 variables que en local:
`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `SESSION_SECRET`, `PORT`.

#### 5. Apuntar el dominio al servidor

En el panel DNS del dominio (Cloudflare u otro), un registro **A** apuntando
al IP del VPS. Puede tardar unos minutos en propagarse.

#### 6. Agregar HTTPS real

`apps/web/nginx.conf` hoy sirve solo HTTP (pensado para probarlo local en
`:8080`) — **no exponer así a internet**. Antes de levantarlo en el VPS, hay
que sumar certificado TLS. Dos caminos:

- **Más simple**: reemplazar el servicio `web` de `docker-compose.yml` por
  [Caddy](https://caddyserver.com/) en vez de nginx — HTTPS automático con
  Let's Encrypt con un Caddyfile de pocas líneas, sin certbot ni renovación
  manual.
- **Alternativa**: mantener nginx y correr `certbot` aparte para emitir y
  renovar el certificado, apuntando nginx a los archivos que genera.

#### 7. Levantarlo

```bash
docker compose up -d --build
```

#### 8. Probar

Abrir el dominio en el navegador, loguearse, navegar un par de rutas
(`/tracker`, `/microacciones`) y confirmar que todo responde igual que en
local.

#### 9. Seguridad mínima del servidor

```bash
ufw allow OpenSSH
ufw allow 80,443/tcp
ufw enable
```

Firewall activo + login SSH solo por clave (paso 2) — lo mínimo antes de
dejar el servidor expuesto a internet.

## Precios aproximados para arrancar

| Servicio | Opción | Precio |
|---|---|---|
| VPS | Hetzner (plan más chico) | ~€6–6.50/mes |
| VPS | DigitalOcean (1 GB RAM) | ~$6/mes |
| Dominio | Cloudflare Registrar, `.com` | ~$10.50/año (sube a ~$11.20 desde nov. 2026) |
| Dominio | Cloudflare Registrar, `.app` | ~$8.20 primer año, ~$14.20/año después |
| HTTPS | Let's Encrypt (Caddy o certbot) | Gratis |
| Base de datos | Turso, plan gratis (5 GB, 500M lecturas/mes) | Gratis — alcanza de sobra para una beta de un solo usuario |

**Total aproximado: ~$6–7/mes de servidor + ~$10–11 una vez al año de
dominio.**

Fuentes de precios (consultadas en octubre 2026, pueden variar):
[Hetzner Cloud](https://www.hetzner.com/cloud/) ·
[DigitalOcean Droplets](https://www.digitalocean.com/pricing/droplets) ·
[Turso Pricing](https://turso.tech/pricing) ·
[Cloudflare Registrar](https://domainoffer.net/registrar/cloudflare)

## Más adelante

- App móvil nativa (fuera de alcance de este documento).
- Backups automáticos del VPS (snapshot) si se vuelve algo crítico.
- Notificaciones push reales (hoy "Revisión del día"/recordatorios de WOOP
  son banners dentro de la app, no push — ver `README.md`).
