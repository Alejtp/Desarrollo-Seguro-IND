---
title: "Manual de Implementación — pnkSecurity Cloud"
subtitle: "React · Node/Express · PostgreSQL · Docker · AWS (RDS, ALB, Auto Scaling) · Cloudflare"
author: "Alejandro Tapia — Desarrollo Seguro"
date: "Noviembre 2026"
---

# 1. Introducción

Este documento describe cómo se implementa, despliega y utiliza la nueva versión del sistema de **cartas digitales pnkSecurity**. El proyecto original (PHP + MySQL, rama `mejoras`) se reconstruyó con la siguiente arquitectura, manteniendo el diseño visual del frontend:

| Capa | Tecnología | Ubicación en el repositorio |
|---|---|---|
| Frontend | React 18 + Vite, servido por Nginx | `frontend/` |
| Backend | Node.js 22 + Express (API REST) | `backend/` |
| Base de datos | PostgreSQL 16 (local en Docker / Amazon RDS en AWS) | `db/init.sql` |
| Contenedores | Docker + Docker Compose | `docker-compose.yml`, `docker-compose.aws.yml` |
| Nube | AWS: RDS, Application Load Balancer, Auto Scaling Group | `infra/aws/` |
| DNS y HTTPS | Cloudflare (configuración manual) | sección 10 |
| Automatización | Script maestro | `deploy.sh` |

## 1.1 Arquitectura

```
                    Usuario (navegador)
                           │  HTTPS
                           ▼
              ┌────────────────────────────┐
              │ Cloudflare (DNS + TLS/WAF) │   ← configuración manual
              └─────────────┬──────────────┘
                            │ HTTPS (Full strict) o HTTP (Flexible)
                            ▼
              ┌────────────────────────────┐
              │ Application Load Balancer  │   sg: 80/443
              └──────┬──────────────┬──────┘
                     │              │   health check /api/health
            ┌────────▼───┐    ┌─────▼──────┐
            │ EC2 (AZ a) │    │ EC2 (AZ b) │ … Auto Scaling Group (2 a 4)
            │ ┌────────┐ │    │ ┌────────┐ │   sg: solo desde el ALB
            │ │ Nginx  │ │    │ │ Nginx  │ │   React + proxy /api
            │ │ React  │ │    │ │ React  │ │
            │ └───┬────┘ │    │ └───┬────┘ │
            │ ┌───▼────┐ │    │ ┌───▼────┐ │
            │ │Express │ │    │ │Express │ │   API REST (Node)
            │ └───┬────┘ │    │ └───┬────┘ │
            └─────┼──────┘    └─────┼──────┘
                  └───────┬─────────┘ TLS, puerto 5432
                          ▼
              ┌────────────────────────────┐
              │ Amazon RDS PostgreSQL 16   │   sg: solo desde las EC2
              │ (privada, cifrada)         │
              └────────────────────────────┘
```

Cada instancia EC2 ejecuta **dos contenedores** (frontend con Nginx y backend con Express). La base de datos es compartida (RDS), por lo que cualquier instancia puede atender a cualquier usuario: la sesión viaja en un JWT dentro de una cookie y el carrito se guarda en PostgreSQL. Esto es lo que permite escalar horizontalmente detrás del Load Balancer.

En el entorno local, la base de datos es un tercer contenedor (`db`).

# 2. Estructura del repositorio

```
.
├── deploy.sh                 Script maestro (local / aws / estado / destruir)
├── docker-compose.yml        Entorno local: db + backend + frontend
├── docker-compose.aws.yml    Entorno AWS: backend + frontend (BD = RDS)
├── .env.example              Plantilla de variables (secretos) para local
├── db/init.sql               Esquema PostgreSQL + datos de ejemplo
├── backend/
│   ├── Dockerfile
│   └── src/
│       ├── index.js          Arranque, seguridad, manejo de errores
│       ├── config.js         Variables de entorno
│       ├── db.js             Pool PG, migración automática, admin inicial
│       ├── middleware/       auth (JWT/roles) y validar (zod)
│       └── routes/           auth, publico, carrito, admin
├── frontend/
│   ├── Dockerfile            Build de React + Nginx
│   ├── nginx/default.conf    Proxy /api, cabeceras de seguridad, SPA
│   ├── public/               CSS, íconos e imágenes del sitio original
│   └── src/
│       ├── pages/            Inicio, Restaurante (carta), Carrito, Registro
│       └── admin/            Panel de administración (CRUD)
├── infra/aws/
│   ├── aws.sh                Crea/consulta/destruye la infraestructura
│   ├── user-data.sh          Arranque de cada EC2 (Docker + app)
│   └── config.env.example    Parámetros del despliegue
├── docs/                     Este manual
└── legacy/                   Código PHP original (solo referencia)
```

# 3. Requisitos

**Para ejecutar en local**

- Docker Desktop (Windows/macOS) o Docker Engine + plugin Compose (Linux).
- Git y `openssl` (incluidos en Git Bash en Windows).
- Navegador moderno.

**Para desplegar en AWS**

- Cuenta de AWS Academy (Learner Lab) u otra cuenta AWS.
- AWS CLI v2 con credenciales. Lo más simple es usar **AWS CloudShell** (ya trae AWS CLI, git y las credenciales del laboratorio).
- El repositorio debe ser **público** (las instancias EC2 lo clonan al arrancar).

**Para HTTPS y DNS**

- Una cuenta gratuita de Cloudflare y un dominio cuyo DNS se administre en Cloudflare.

# 4. Repositorio Git y rama de trabajo

El proyecto parte de la rama `mejoras` del repositorio del equipo (`renato-26/Desarrollo-seguro`), que se copió a un repositorio propio. Esa historia quedó como `main`, y todo el trabajo nuevo está en la rama **`alejandro`**.

```bash
git clone https://github.com/Alejtp/Desarrollo-Seguro-IND.git
cd Desarrollo-Seguro-IND
git checkout alejandro
```

Para trabajar sobre la rama y publicar cambios:

```bash
git add .
git commit -m "descripción del cambio"
git push origin alejandro
```

> El archivo `.env` y la carpeta `infra/aws/.estado` contienen secretos y están excluidos en `.gitignore`. Nunca deben subirse al repositorio.

# 5. Ejecución local con Docker

## 5.1 Con el script maestro (recomendado)

```bash
./deploy.sh local
```

El script:

1. Verifica que Docker esté disponible.
2. Si no existe `.env`, lo crea con contraseñas y secretos **aleatorios**, y muestra en pantalla la contraseña del administrador.
3. Construye las imágenes y levanta los tres contenedores (`docker compose up -d --build`).
4. Espera a que `/api/health` responda y muestra la URL.

Resultado: sitio en `http://localhost` y panel en `http://localhost/admin`.

Otros comandos:

| Comando | Acción |
|---|---|
| `./deploy.sh logs` | Ver los logs de los contenedores |
| `./deploy.sh bajar` | Detener los contenedores (los datos se conservan en el volumen `pgdata`) |
| `docker compose down -v` | Detener y **borrar** la base de datos local |

## 5.2 Paso a paso manual

```bash
cp .env.example .env
# Editar .env: PGPASSWORD, JWT_SECRET (openssl rand -base64 48), ADMIN_PASSWORD
docker compose up -d --build
docker compose ps
```

## 5.3 Qué hace cada contenedor

| Contenedor | Imagen | Puerto | Función |
|---|---|---|---|
| `db` | postgres:16-alpine | interno 5432 (no publicado) | Base de datos con volumen persistente `pgdata` |
| `backend` | `pnk-backend` (node:22-alpine) | interno 4000 | API REST. Al arrancar aplica `db/init.sql` si la BD está vacía y crea el usuario administrador |
| `frontend` | `pnk-frontend` (nginx:1.27-alpine) | **80** publicado | Sirve React y reenvía `/api/*` al backend |

Solo el puerto 80 del frontend queda expuesto. La base de datos y la API no son accesibles directamente desde fuera de la red de Docker.

## 5.4 Desarrollo sin Docker (opcional)

```bash
# Terminal 1 – backend (requiere un PostgreSQL local)
cd backend && npm install
PGHOST=localhost PGUSER=pnk PGPASSWORD=... PGDATABASE=pnk_security \
JWT_SECRET=$(openssl rand -base64 48) ADMIN_EMAIL=admin@pnk.cl ADMIN_PASSWORD=... npm run dev

# Terminal 2 – frontend con recarga en caliente
cd frontend && npm install && npm run dev     # http://localhost:5173
```

# 6. Uso del sitio público

El frontend React reproduce el diseño del sitio PHP original (mismas hojas de estilo Bootstrap 4, `style.css`, íconos e imágenes).

| Ruta | Página | Equivale a (PHP) |
|---|---|---|
| `/` | Listado de restaurantes | — (nuevo) |
| `/restaurante/:id` | Carta del restaurante | `index.php?id=` |
| `/restaurante/:id/carrito` | Productos seleccionados | `mostrar_carrito.php` |
| `/registro` | Crear cuenta de cliente | — (nuevo) |
| `/?id=1`, `/index.php?id=1` | Redirige a `/restaurante/1` | compatibilidad con QR antiguos |

![Carta de un restaurante](img/carta.png)

**Flujo de un cliente**

1. Abre la carta del restaurante (por ejemplo desde el código QR de la mesa).
2. Navega por las pestañas (Vinos, Entradas, Principales…) y por los **Menús Destacados**.
3. Inicia sesión con el formulario de la barra superior (o crea una cuenta).
4. Presiona **Seleccionar** en los productos que quiere; aparece el aviso de confirmación.
5. En **Productos Seleccionados** revisa la lista y el total, elimina productos o vacía todo.
6. Llama al garzón para confirmar el pedido.
7. Puede dejar un **comentario**; el nombre del autor se toma de la sesión.

![Productos seleccionados](img/carrito.png)

Usuario de prueba incluido en los datos de ejemplo: `alondra@gmail.com` / `alondra01` (rol cliente).

# 7. Panel de administración

Disponible en `/admin`. Solo usuarios con rol **admin** pueden entrar; un cliente recibe "Acceso no autorizado" tanto en la interfaz como en la API.

El primer administrador se crea automáticamente al arrancar el backend con las variables `ADMIN_EMAIL` y `ADMIN_PASSWORD` (en local están en `.env`; en AWS se generan y guardan en SSM Parameter Store). Desde el panel se pueden crear más administradores.

![Resumen del panel](img/admin-resumen.png)

| Módulo | Qué permite |
|---|---|
| **Resumen** | Totales de restaurantes, cartas, categorías, ítems, usuarios y comentarios |
| **Restaurantes** | Crear, editar y eliminar restaurantes con su dirección, RUT, teléfono, correo y logo |
| **Cartas** | Elegir un restaurante y administrar sus cartas (nombre, orden, visible, foto) |
| **Categorías** | Elegir restaurante → carta y administrar sus categorías |
| **Ítems** | Elegir restaurante → carta → categoría y administrar platos/bebidas: precio, descripción, observaciones, tiempo, puntuación (0–5), destacado, visible, orden y foto |
| **Usuarios** | Crear usuarios, cambiar rol (cliente/admin), restablecer contraseña y desactivar |
| **Comentarios** | Moderar (eliminar) comentarios de todos los restaurantes |

![Ítems: filtros en cascada](img/admin-items.png)

**Ejemplo: publicar un restaurante nuevo con su carta**

1. *Restaurantes → + Nuevo*: completar nombre, RUT (`12345678-9`), teléfono y dirección; subir el logo. *Crear*.
2. *Cartas*: seleccionar el restaurante → *+ Nuevo* → "Rolls", orden 1, visible.
3. *Categorías*: seleccionar restaurante y carta → *+ Nuevo* → "Rolls fríos".
4. *Ítems*: seleccionar restaurante, carta y categoría → *+ Nuevo* → nombre, precio, foto; marcar *Destacado* si debe aparecer arriba.
5. En la tabla de restaurantes, el enlace **Ver** abre la carta pública.

**Notas**

- Eliminar es un **borrado lógico** (columna `eliminado`), igual que en el modelo original: el registro deja de mostrarse pero se conserva.
- Las imágenes aceptan JPG, PNG o WEBP de hasta 2 MB. Se guardan en PostgreSQL para que todas las instancias del Auto Scaling Group las vean.
- Los cambios se reflejan de inmediato en la carta pública.

# 8. API REST

Todas las rutas comienzan con `/api`. Las respuestas son JSON.

| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| GET | `/health` | público | Estado de la API y la BD (lo usa el Load Balancer) |
| POST | `/auth/login` | público (limitado 10/15 min) | Inicia sesión; deja cookie `pnk_token` |
| POST | `/auth/registro` | público (limitado) | Crea cuenta de cliente |
| POST | `/auth/logout` | público | Cierra sesión |
| GET | `/auth/me` | público | Usuario actual o `null` |
| GET | `/restaurantes` | público | Restaurantes activos |
| GET | `/restaurantes/:id` | público | Datos y dirección |
| GET | `/restaurantes/:id/menu` | público | Destacados + cartas › categorías › ítems |
| GET | `/restaurantes/:id/comentarios` | público | Comentarios |
| POST | `/restaurantes/:id/comentarios` | sesión | Publicar comentario |
| GET/POST/DELETE | `/carrito` | sesión | Ver, agregar (`{itemId}`), vaciar |
| DELETE | `/carrito/:id` | sesión | Quitar una línea propia |
| GET | `/imagenes/:id` | público | Imagen subida desde el panel |
| GET | `/admin/resumen` | admin | Totales |
| GET/POST/PUT/DELETE | `/admin/restaurantes[/:id]` | admin | CRUD restaurantes + dirección |
| GET/POST/PUT/DELETE | `/admin/cartas[/:id]?restaurante=` | admin | CRUD cartas |
| GET/POST/PUT/DELETE | `/admin/categorias[/:id]?carta=` | admin | CRUD categorías |
| GET/POST/PUT/DELETE | `/admin/items[/:id]?categoria=` | admin | CRUD ítems |
| GET/POST/PUT/DELETE | `/admin/usuarios[/:id]` | admin | Usuarios (DELETE = desactivar) |
| GET/DELETE | `/admin/comentarios[/:id]` | admin | Moderación |
| POST | `/admin/imagenes` | admin | Subir imagen (`multipart`, campo `imagen`) |

# 9. Despliegue en AWS

## 9.1 Qué se crea

El script `infra/aws/aws.sh` (invocado por `./deploy.sh aws`) crea, en orden:

| Paso | Recurso | Detalle |
|---|---|---|
| 1 | Red | Usa la VPC por defecto y una subred por zona de disponibilidad |
| 2 | Security Groups | `pnk-alb-sg` (80/443 público o solo Cloudflare), `pnk-app-sg` (80 solo desde el ALB), `pnk-rds-sg` (5432 solo desde las EC2) |
| 3 | **Amazon RDS** | PostgreSQL, `db.t3.micro`, 20 GB, **no pública**, almacenamiento cifrado, backups de 1 día |
| 4 | SSM Parameter Store | Endpoint y credenciales de RDS, `JWT_SECRET` y admin como `SecureString` |
| 5 | Launch Template | Amazon Linux 2023, `t3.small`, IMDSv2 obligatorio, disco cifrado, `LabInstanceProfile` y el `user-data` |
| 6 | Target Group | HTTP 80, health check `GET /api/health` |
| 7 | **Application Load Balancer** | Público, en todas las AZ. Listener 80 (o 443 si hay certificado) |
| 8 | **Auto Scaling Group** | Mínimo 2, deseado 2, máximo 4, health check del ELB |
| 9 | Política de escalado | *Target tracking*: mantiene la CPU promedio en 50 % (crea alarmas de CloudWatch automáticamente) |

Al arrancar, cada instancia ejecuta `infra/aws/user-data.sh`: instala Docker, Compose y Git, clona el repositorio (rama `alejandro`), lee los secretos desde SSM, genera el `.env` y ejecuta `docker compose -f docker-compose.aws.yml up -d --build`. El primer backend que se conecta a la RDS vacía aplica `db/init.sql` (con un *advisory lock* para que no lo hagan dos instancias a la vez) y crea el administrador.

## 9.2 Preparación (AWS Academy)

1. Entrar a **AWS Academy → Learner Lab → Start Lab** y esperar el indicador verde.
2. Abrir la consola de AWS (botón **AWS**) y confirmar la región **us-east-1 (N. Virginia)**.
3. Abrir **CloudShell** (ícono `>_` en la barra superior).
4. Clonar el repositorio y configurar:

```bash
git clone https://github.com/Alejtp/Desarrollo-Seguro-IND.git
cd Desarrollo-Seguro-IND && git checkout alejandro
cp infra/aws/config.env.example infra/aws/config.env
nano infra/aws/config.env        # REPO_URL y, si se quiere, ADMIN_EMAIL
```

> Si se usa una terminal propia en vez de CloudShell, copiar el contenido de **AWS Details → AWS CLI** del laboratorio en `~/.aws/credentials`. Esas credenciales cambian cada vez que se inicia el laboratorio.

## 9.3 Despliegue

```bash
./deploy.sh aws
```

Duración aproximada: 10 a 15 minutos (la RDS es lo más lento). Al terminar muestra la URL del Load Balancer, por ejemplo `http://pnk-alb-123456.us-east-1.elb.amazonaws.com`.

La contraseña del administrador generada queda en `infra/aws/.estado` (`ADMIN_PASSWORD`) y en SSM (`/pnk/app/ADMIN_PASSWORD`):

```bash
grep ADMIN_PASSWORD infra/aws/.estado
```

## 9.4 Verificación

```bash
./deploy.sh estado
```

Muestra el estado de RDS, las instancias del ASG, la salud en el Target Group y hace 5 peticiones a `/api/health`. El campo `instancia` cambia entre peticiones, lo que **demuestra que el Load Balancer reparte la carga** entre las EC2.

Las instancias tardan entre 4 y 6 minutos en quedar `healthy` (instalan Docker y construyen las imágenes).

En la consola web también se puede verificar:

- **EC2 → Load Balancers → pnk-alb**: estado *Active*.
- **EC2 → Target Groups → pnk-tg → Targets**: instancias *healthy*.
- **EC2 → Auto Scaling Groups → pnk-asg → Automatic scaling**: política `pnk-cpu-50`.
- **RDS → Databases → pnk-db**: *Available*.

## 9.5 Probar el autoescalado

**Opción A — prueba de carga** (desde CloudShell):

```bash
# instalar 'hey' (generador de carga)
curl -sL https://hey-release.s3.us-east-2.amazonaws.com/hey_linux_amd64 -o hey && chmod +x hey
ALB=$(grep ALB_DNS infra/aws/.estado | cut -d= -f2)
./hey -z 10m -c 200 http://$ALB/api/restaurantes/1/menu
```

Al superar el 50 % de CPU durante algunos minutos, CloudWatch dispara la alarma y el ASG lanza nuevas instancias (hasta 4). Observar en **Auto Scaling Groups → Activity**. Al terminar la carga, el grupo vuelve a 2 instancias después de unos 15 minutos.

**Opción B — demostración manual:**

```bash
aws autoscaling set-desired-capacity --auto-scaling-group-name pnk-asg --desired-capacity 3
```

**Prueba de autorrecuperación:** terminar una instancia desde la consola (EC2 → Instances → Terminate). El ASG detecta que falta capacidad y crea otra automáticamente, mientras el ALB envía el tráfico a la instancia sana.

## 9.6 Publicar una nueva versión

1. Hacer `git push` de los cambios a la rama `alejandro`.
2. Ejecutar de nuevo `./deploy.sh aws`. Los recursos existentes se reutilizan; se crea una nueva versión del Launch Template y se inicia un *instance refresh* que reemplaza las instancias de forma gradual (mínimo 50 % sanas).

## 9.7 Eliminar todo

```bash
./deploy.sh destruir
```

Pide confirmación y elimina ASG, ALB, Target Group, Launch Template, RDS (sin snapshot), parámetros SSM y Security Groups.

> **Learner Lab:** al terminar la sesión, el laboratorio detiene las instancias y la RDS, pero no las borra. Al volver a iniciar el laboratorio, el ASG recrea las instancias. Si el presupuesto es limitado, ejecutar `./deploy.sh destruir` al terminar.

# 10. Cloudflare: DNS y HTTPS (configuración manual)

Cloudflare actúa como DNS del dominio y como *proxy* inverso: el navegador se conecta a Cloudflare por HTTPS con un certificado válido, y Cloudflare reenvía la petición al Load Balancer.

## 10.1 Agregar el dominio

1. Crear una cuenta en <https://dash.cloudflare.com> → **Add a domain** → escribir el dominio → plan **Free**.
2. Cloudflare muestra dos *nameservers* (por ejemplo `ana.ns.cloudflare.com`). En el registrador del dominio (NIC Chile, Namecheap, etc.), reemplazar los nameservers por esos dos.
3. Esperar a que el dominio aparezca como **Active** (de minutos a algunas horas).

## 10.2 Registro DNS hacia el Load Balancer

En **DNS → Records → Add record**:

| Tipo | Nombre | Destino | Proxy |
|---|---|---|---|
| CNAME | `@` (o `pnk`) | `pnk-alb-xxxx.us-east-1.elb.amazonaws.com` | **Proxied** (nube naranja) |
| CNAME | `www` | `@` | **Proxied** |

Se usa CNAME porque la IP del Load Balancer cambia; Cloudflare permite CNAME en la raíz del dominio (*CNAME flattening*). La nube naranja es imprescindible: sin ella no hay HTTPS de Cloudflare ni se oculta el origen.

## 10.3 Modo SSL/TLS

En **SSL/TLS → Overview** elegir uno de estos modos:

**Opción recomendada — Full (strict) con Origin Certificate** (cifrado de extremo a extremo):

1. **SSL/TLS → Origin Server → Create Certificate** → RSA 2048, hostnames `*.dominio.cl, dominio.cl`, validez 15 años → *Create*.
2. Guardar el certificado como `infra/aws/certs/cert.pem` y la clave privada como `infra/aws/certs/key.pem` (la carpeta está en `.gitignore`).
3. Volver a ejecutar `./deploy.sh aws`. El script importa el certificado en **ACM**, crea el listener **443 HTTPS** en el ALB y convierte el 80 en redirección a 443.
4. En Cloudflare, poner el modo en **Full (strict)**.

**Opción simple — Flexible** (sin certificado en AWS): el navegador → Cloudflare va por HTTPS, Cloudflare → ALB por HTTP. Funciona con el listener 80 que se crea por defecto, pero el tramo Cloudflare–AWS no va cifrado; usar solo si no se puede importar certificados en ACM.

## 10.4 Ajustes de seguridad recomendados

| Menú | Ajuste |
|---|---|
| SSL/TLS → Edge Certificates | **Always Use HTTPS**: On |
| SSL/TLS → Edge Certificates | **Minimum TLS Version**: 1.2 |
| SSL/TLS → Edge Certificates | **HSTS**: habilitar (max-age 6 meses) una vez verificado que todo funciona por HTTPS |
| SSL/TLS → Edge Certificates | **Automatic HTTPS Rewrites**: On |
| Security → Settings | Security Level: Medium; Bot Fight Mode: On |

Opcional: con `SOLO_CLOUDFLARE=true` en `config.env` el Security Group del ALB solo acepta las IP publicadas por Cloudflare, de modo que nadie puede saltarse Cloudflare entrando directo por el DNS del ALB.

## 10.5 Verificación

```bash
curl -I https://dominio.cl
# HTTP/2 200 · server: cloudflare · x-frame-options: DENY · content-security-policy: ...
curl https://dominio.cl/api/health
```

En el navegador debe verse el candado y el certificado emitido para el dominio.

# 11. Seguridad implementada

Las correcciones del proyecto PHP (VUL-01 a VUL-10) se mantienen en la nueva arquitectura:

| Riesgo | Medida en la nueva versión |
|---|---|
| Inyección SQL (VUL-08, VUL-10) | 100 % consultas parametrizadas (`$1, $2…` de `pg`); en el CRUD los nombres de columna salen de una lista blanca |
| Contraseñas en texto plano (VUL-07) | bcrypt (coste 12); el hash nunca se devuelve por la API |
| XSS almacenado (VUL-06) | React escapa todo el texto; CSP `script-src 'self'` en Nginx |
| Control de acceso (VUL-09) | JWT firmado (HS256) en cookie `httpOnly`, `SameSite=Strict` y `Secure`; middleware de rol `admin`; el carrito y los comentarios usan el usuario del token |
| Sesiones (VUL-02) | Token con expiración de 2 h; sin estado en el servidor |
| Cabeceras HTTP (VUL-03) | `helmet` en Express + CSP, X-Frame-Options, nosniff, Referrer-Policy en Nginx |
| Divulgación de errores (VUL-05) | Manejador global: detalle solo en el log, mensaje genérico al cliente; `server_tokens off`, sin `X-Powered-By` |
| Fuerza bruta | Límite de 10 intentos de login por IP cada 15 min y 300 req/min por IP en la API |
| Validación de entrada | Esquemas `zod` en cada ruta; campos no permitidos se descartan (sin *mass assignment*) |
| Subida de archivos | Máx. 2 MB, lista blanca y verificación de la firma real (JPG/PNG/WEBP) |
| Secretos | Fuera del código: `.env` (local) y SSM Parameter Store SecureString (AWS) |
| Red | BD sin puerto público; RDS privada; EC2 solo accesibles desde el ALB; contenedor backend sin root |
| Transporte | HTTPS en Cloudflare; TLS entre backend y RDS; TLS 1.2+ en el ALB |
| Infraestructura | IMDSv2 obligatorio, discos EBS y RDS cifrados |

# 12. Solución de problemas

| Síntoma | Causa probable / solución |
|---|---|
| `./deploy.sh local` dice que falta Docker | Abrir Docker Desktop y esperar a que inicie |
| Puerto 80 ocupado | Cambiar `HTTP_PORT=8080` en `.env` y usar `http://localhost:8080` |
| No puedo entrar al panel | Revisar `ADMIN_EMAIL`/`ADMIN_PASSWORD` en `.env`; el admin se crea solo si ese correo no existía |
| Cambié `ADMIN_PASSWORD` y no funciona | Se usa solo la primera vez; cambiar la contraseña desde *Usuarios* o con `docker compose down -v` (borra datos) |
| Targets *unhealthy* en AWS | Esperar 6 min; luego revisar el log de arranque: EC2 → instancia → *Actions → Monitor → Get system log*, o con SSM Session Manager: `sudo cat /var/log/pnk-user-data.log` |
| `git clone` falla en las EC2 | El repositorio debe ser público y `REPO_URL`/`BRANCH` correctos en `config.env` |
| Error al leer parámetros SSM | La instancia necesita el rol `LabInstanceProfile` (Academy) o uno con `ssm:GetParameter` |
| Credenciales AWS expiradas | Reiniciar el Learner Lab y volver a copiar las credenciales (o usar CloudShell) |
| Error 521/522 en Cloudflare | El ALB no responde: revisar `./deploy.sh estado` y el Security Group del ALB |
| Error 525/526 en Cloudflare | Modo *Full (strict)* sin certificado de origen en el ALB: importar el certificado (10.3) o usar *Flexible* |
| Bucle de redirecciones | Modo *Flexible* + listener 80 que redirige a 443: usar *Full (strict)* |
