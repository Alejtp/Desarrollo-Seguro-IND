---
title: "Informe técnico — Evaluación 4"
subtitle: "Programación Segura (CI3064) · Pipeline Jenkins, pruebas OWASP ASVS 5.0.0 y despliegue en AWS"
author: "Alejandro Joel Tapia Paz"
date: "Diciembre 2026"
---

# 1. Datos de la entrega

| Ítem | Valor |
|---|---|
| Alumno | Alejandro Joel Tapia Paz (trabajo individual, autorizado por el docente) |
| Proyecto | pnkSecurity — cartas digitales para restaurantes |
| Repositorio | <https://github.com/Alejtp/Desarrollo-Seguro-IND> · rama **`alejandro`** |
| Dominio de prueba | <https://alejtp.dpdns.org> (Cloudflare, proxy activado) |
| Commit de **bloqueo** | **`c25cac5db7dc79550adcb11b596fbe6c1b49d2ef`** — Jenkins **#4**: FALLÓ, no se desplegó |
| Commit de **corrección** | **`e931ea88839f56c7dc5d6085de6236a6501fc1f1`** — Jenkins **#5**: OK, desplegado y verificado |
| Versión publicada verificada | `e931ea8…` en `https://alejtp.dpdns.org/api/version` |
| Ambiente evaluado | `pruebas` (AWS Academy Learner Lab, us-east-1) |
| Supabase | No se utiliza. Toda la persistencia está en Amazon RDS para PostgreSQL. |

## 1.1 Resumen de cumplimiento

| Requisito de la pauta | Estado | Sección |
|---|---|---|
| React + Node.js, recorrido de una operación con BD | Cumplido | 3.3 |
| RDS PostgreSQL Multi-AZ, sin acceso público, 5432 solo desde la app | Cumplido | 3.5, 8 |
| ≥ 2 instancias en 2 zonas, ruta de salud en el balanceador | Cumplido | 3.5 |
| Cloudflare: dominio, DNS, destino, proxy, cifrado y HTTPS | Cumplido | 3.6 |
| Repositorio con versiones fijadas, pruebas, Jenkinsfile, script y migraciones | Cumplido | 4.1 – 4.3 |
| Pipeline con 6 etapas, umbrales justificados y evidencia conservada | Cumplido | 4.4 |
| Script de despliegue con ambiente/versión, verificación y código de error | Cumplido | 4.5 |
| Credenciales: identidad de Jenkins, permisos, secretos fuera de Git/bundle/logs | Cumplido | 4.6 |
| 6 pruebas ASVS con ficha | Cumplido (14/14 casos) | 5 |
| Bloqueo y corrección en dos ejecuciones | Cumplido (#4 y #5) | 6 |
| Continuidad al retirar un destino | Cumplido (0 errores) | 7 |
| Diagrama, guía reproducible, trazabilidad | Cumplido | 3.1, 9, 6.3 |

# 2. Contexto

La aplicación original (PHP + MySQL, rama `mejoras` del equipo) se reconstruyó en la Evaluación 3 con **React** (interfaz), **Node.js/Express** (API REST), **PostgreSQL** y **Docker**, y se desplegó en AWS detrás de un **Application Load Balancer** con **Auto Scaling**. En esta entrega se agregó:

- un pipeline de **Jenkins** que prueba, analiza, compila y despliega;
- **14 pruebas automatizadas** que verifican seis controles de **OWASP ASVS 5.0.0**;
- invalidación real de la sesión en el servidor y registro de eventos de autenticación;
- un **script de despliegue por versión** con verificación desde el dominio;
- **RDS Multi-AZ**, **HTTPS de extremo a extremo** con Cloudflare (*Full strict*) y una prueba de continuidad.

# 3. Arquitectura

## 3.1 Diagrama

![Arquitectura del ambiente "pruebas"](arquitectura.svg)

## 3.2 Componentes

| Componente | Tecnología | Dónde corre | Archivo principal |
|---|---|---|---|
| Interfaz | React 18.3.1 + Vite 5.4.21, react-router-dom 7.18.7 | Contenedor `frontend` (Nginx 1.27) en cada EC2 | `frontend/src/` |
| Proxy y cabeceras | Nginx: estáticos, `/api` → backend, CSP, X-Frame-Options | Mismo contenedor | `frontend/nginx/default.conf` |
| API | Node.js 22 + Express 4.22.3, zod 4.6.7, pg 8.23.1 | Contenedor `backend` en cada EC2 | `backend/src/app.js` |
| Base de datos | Amazon RDS PostgreSQL 18.3, `db.t3.micro`, Multi-AZ | Subredes privadas de RDS, us-east-1d / us-east-1b | `db/migraciones/*.sql` |
| Balanceador | Application Load Balancer `pnk-alb`, Target Group `pnk-tg` | Subredes públicas en varias AZ | `infra/aws/aws.sh` |
| Cómputo | Auto Scaling Group `pnk-asg` (mín 2, máx 4), EC2 t3.small | Varias AZ | `infra/aws/user-data.sh` |
| Secretos | SSM Parameter Store (`/pnk/app/*`, SecureString) | AWS | `infra/aws/aws.sh` |
| CI/CD | Jenkins LTS (Node 22, AWS CLI v2, Docker CLI) | EC2 t3.medium `pnk-jenkins` | `Jenkinsfile`, `infra/jenkins/` |
| DNS / TLS | Cloudflare Free, dominio `alejtp.dpdns.org` | Cloudflare | Configuración manual (3.6) |

## 3.3 Recorrido de una operación que escribe y lee en la base de datos

**Operación de escritura: crear un restaurante desde el panel de administración** (evidencia: sección 8, registro "Restaurante Prueba RDS").

1. **React** — `frontend/src/admin/Crud.jsx` envía `POST /api/admin/restaurantes` con `fetch` (`frontend/src/api.js`). La cookie de sesión viaja sola (`credentials: 'same-origin'`); el JavaScript nunca ve el token.
2. **Cloudflare → ALB → Nginx** — la petición llega por HTTPS y Nginx la reenvía a `http://backend:4000`.
3. **Express — autenticación** — `usuarioOpcional` (`backend/src/middleware/auth.js`, línea 43) verifica la firma del JWT **y** que su `jti` siga vigente en la tabla `sesiones` (no revocado ni vencido). El rol se lee desde la base de datos, no desde el token.
4. **Express — autorización** — `router.use(requiereAdmin)` (`backend/src/routes/admin.js`, línea 11): sin sesión responde 401 y con rol distinto de `admin` responde 403.
5. **Express — validación** — `validar({ body: esquemaRest })` aplica el esquema zod (RUT con formato, largos máximos, correo). Los campos que no están en el esquema se descartan.
6. **Acceso a datos** — transacción con consultas parametrizadas: `INSERT INTO direcciones …` y `INSERT INTO restaurantes … VALUES ($1,…,$7)`.
7. **RDS** — los datos quedan en la instancia **`pnk-db`**, base **`pnk_security`**, tablas **`direcciones`** y **`restaurantes`**.

**Operación de lectura:** `GET /api/restaurantes` (`backend/src/routes/publico.js`, líneas 14 – 25) consulta las mismas tablas con `$1` y el sitio público lo muestra.

La validación y la autorización se aplican **en la API** (capa de confianza), no solo en React. Además, la base tiene restricciones propias (`CHECK (puntuacion BETWEEN 0 AND 5)`, `CHECK (precio >= 0)`, claves foráneas) como segunda barrera.

## 3.4 Dónde se almacenan los datos

| Dato | Ubicación |
|---|---|
| Restaurantes, cartas, categorías, ítems, comentarios | RDS `pnk-db` → base `pnk_security` → tablas homónimas |
| Usuarios (hash bcrypt, coste 12) y rol | Tabla `usuarios` |
| Sesiones activas (jti, vencimiento, revocación) | Tabla `sesiones` (migración `002_sesiones_y_auditoria.sql`) |
| Carrito por usuario | Tabla `carrito_items` |
| Imágenes subidas desde el panel | Tabla `imagenes` (BYTEA), para que todas las instancias las vean |
| Secretos de la aplicación | SSM Parameter Store `/pnk/app/*` (no en la BD ni en Git) |

## 3.5 Red, zonas y balanceador

| Elemento | Configuración |
|---|---|
| Instancias de la aplicación | `i-04934fa5508220d95` en **us-east-1c** y `i-08ab187da2eb49c13` en **us-east-1f**, ambas `InService`/`Healthy` (evidencia 16). El ASG reparte las instancias entre las subredes de 5 zonas; durante la entrega rotaron por reemplazos (por ejemplo, `i-0b335…` e `i-0e02e…` en la prueba de continuidad), siempre en zonas distintas. |
| Load Balancer | `pnk-alb`, *internet-facing*, nodos en **us-east-1a, 1b, 1c, 1d y 1f** |
| Listeners | **443 HTTPS** → *forward* a `pnk-tg`, política `ELBSecurityPolicy-TLS13-1-2-2021-06`, certificado de origen de Cloudflare en ACM · **80 HTTP** → *redirect* 301 a HTTPS (evidencia 17) |
| Ruta de salud | Target Group `pnk-tg`: **HTTP `GET /api/health`**, código esperado **200**, intervalo **15 s**, **2** comprobaciones para pasar a sano y 3 para pasar a no sano; *deregistration delay* de 30 s |
| Security Group ALB (`pnk-alb-sg`) | Entrada 80 y 443 |
| Security Group App (`pnk-app-sg`, `sg-0eaa83f9bec99729c`) | Entrada 80 **solo desde `pnk-alb-sg`** |
| Security Group RDS (`pnk-rds-sg`, `sg-05d9837743a83416b`) | Entrada 5432 **solo desde `sg-0eaa83f9bec99729c`**, sin rangos CIDR |
| Security Group Jenkins (`pnk-jenkins-sg`) | Entrada 8080 solo desde la IP pública del alumno (/32) |

La ruta `/api/health` es dinámica: ejecuta `SELECT 1` contra RDS y responde con `Cache-Control: no-store`, versión e identificador de instancia. Si la base no responde devuelve **503**, y el balanceador deja de enviar tráfico a esa instancia.

## 3.6 Cloudflare

| Ítem | Valor |
|---|---|
| Dominio de prueba | `alejtp.dpdns.org`, registrado en DigitalPlat FreeDomain y delegado a Cloudflare (NS `lakas.ns.cloudflare.com`, `sreeni.ns.cloudflare.com`) |
| Registros DNS | `CNAME @ → pnk-alb-1739951203.us-east-1.elb.amazonaws.com` y `CNAME www → alejtp.dpdns.org` |
| Servicio de AWS al que apunta | Application Load Balancer `pnk-alb` |
| Proxy de Cloudflare | **Sí** (nube naranja): oculta el origen, termina TLS en el borde y vuelve a cifrar hacia AWS |
| Cifrado Cloudflare → origen | Modo **Full (strict)**: Cloudflare exige un certificado válido y emitido por su CA de origen |
| Certificado en el origen | *Cloudflare Origin Certificate*, creado en *SSL/TLS → Origin Server*, (RSA 2048, `*.alejtp.dpdns.org` y `alejtp.dpdns.org`) importado en **ACM** y asociado al listener 443 del ALB (política `ELBSecurityPolicy-TLS13-1-2-2021-06`) |
| HTTP | El listener 80 del ALB redirige con 301 a HTTPS; en Cloudflare está activo *Always Use HTTPS* |
| Verificación | `https://alejtp.dpdns.org` responde con candado (evidencia 02) y el script de despliegue verifica `/api/version` por HTTPS (evidencias 01 y 10) |

La clave privada del certificado de origen se cargó solo en CloudShell (`infra/aws/certs/`, excluida por `.gitignore`), y `git status` lo confirmó: nunca estuvo en el repositorio.

El panel de Cloudflare muestra 55 solicitudes "Ninguno (no es seguro)" frente a 581 por TLS 1.3. Las primeras son visitas que llegaron por `http://` y que Cloudflare redirige a HTTPS con *Always Use HTTPS*; ningún contenido se sirve sin cifrar.

![Cloudflare: dominio activo](../evidencia/18-cloudflare-dominio-activo.png)

![Cloudflare: registros CNAME con proxy](../evidencia/19-cloudflare-dns-cname-proxy.png)

![Cloudflare: modo Completo (estricto)](../evidencia/20-cloudflare-ssl-full-strict.png)

# 4. Automatización y documentación del despliegue

## 4.1 Contenido del repositorio

| Ruta | Contenido |
|---|---|
| `frontend/` | Código React, `package.json` y `package-lock.json`, `Dockerfile`, configuración de Nginx |
| `backend/` | API Express, `package.json` y `package-lock.json`, `Dockerfile`, `eslint.config.js` |
| `backend/test/*.test.js` | 14 pruebas de integración (`node:test` + `supertest`) de los 6 controles ASVS |
| `db/migraciones/` | `001_esquema_inicial.sql`, `002_sesiones_y_auditoria.sql` |
| `Jenkinsfile` | Pipeline declarativo de 6 etapas |
| `scripts/desplegar.sh` | Script de despliegue por ambiente y versión (lo invoca Jenkins) |
| `infra/aws/ambientes/pruebas.env` | Definición del ambiente (sin secretos) |
| `infra/aws/aws.sh`, `infra/aws/user-data.sh` | Creación de la infraestructura y arranque de cada EC2 |
| `infra/jenkins/` | Imagen y creación del servidor Jenkins, política mínima propuesta |
| `scripts/prueba-continuidad.sh`, `scripts/evidencia-rds.sh` | Pruebas del ambiente |
| `.gitleaks.toml`, `.gitignore` | Control de secretos |
| `docs/evidencia/` | Evidencias de esta entrega |

## 4.2 Versiones fijadas

Todas las dependencias se declaran con **versión exacta** (sin `^` ni `~`). Los dos proyectos incluyen `package-lock.json` y `.npmrc` con `save-exact=true`, y Jenkins instala con `npm ci`, que falla si el lock no coincide con `package.json`.

| Backend (producción) | Versión | Frontend (producción) | Versión |
|---|---|---|---|
| express | 4.22.3 | react | 18.3.1 |
| pg | 8.23.1 | react-dom | 18.3.1 |
| zod | 4.6.7 | react-router-dom | 7.18.7 |
| jsonwebtoken | 9.0.3 | **Desarrollo** | |
| bcryptjs | 3.0.3 | vite | 5.4.21 |
| helmet | 8.3.0 | @vitejs/plugin-react | 4.7.0 |
| express-rate-limit | 8.7.4 | **Backend (desarrollo)** | |
| multer | 2.5.0 | eslint / eslint-plugin-security | 9.39.5 / 3.0.1 |
| cookie-parser / morgan | 1.4.7 / 1.12.1 | supertest | 7.3.2 |

Las imágenes base también tienen versión fija: `node:22-alpine`, `nginx:1.27-alpine`, `postgres:16-alpine` (pruebas) y `zricethezav/gitleaks:v8.21.2`.

## 4.3 Migraciones

`backend/src/db.js` aplica en orden los archivos `db/migraciones/NNN_*.sql`, cada uno en una transacción, y los registra en la tabla `schema_migraciones`. Un *advisory lock* (`pg_advisory_lock(424242)`) evita que dos instancias del Auto Scaling Group migren la RDS al mismo tiempo. La migración `002` creó la tabla `sesiones` sobre la base existente sin perder datos.

## 4.4 Pipeline de Jenkins

Trabajo `pnk-pipeline`, de tipo *Pipeline script from SCM* (Git `https://github.com/Alejtp/Desarrollo-Seguro-IND.git`, rama `*/alejandro`, `Jenkinsfile`). Parámetros: `AMBIENTE` (`pruebas`) y `DESPLEGAR` (sí/no).

| # | Etapa | Qué hace | Evidencia conservada |
|---|---|---|---|
| 1 | Obtener commit | `checkout scm`, guarda el SHA en `VERSION` y lo muestra en el nombre del build (`#5 · e931ea8`) | Nombre del build y log |
| 2 | Instalar dependencias | `npm ci` en backend y frontend (en paralelo) | Log |
| 3 | Pruebas | Levanta un PostgreSQL 16 temporal en la red `ci`, ejecuta `npm test` y lo elimina | `junit-backend.xml` (pestaña *Test Result*) y `backend/reports/evidencia/*.json` archivados |
| 4 | Análisis de código y dependencias | ESLint + eslint-plugin-security, `npm audit` (backend y frontend), gitleaks sobre todo el historial de Git | `reports/eslint-backend.json`, `npm-audit-*.json`, `gitleaks.json` archivados |
| 5 | Compilación | `vite build`, revisión de secretos en el bundle de React, `docker build` de ambas imágenes con `APP_VERSION` | Log |
| 6 | Despliegue | `./scripts/desplegar.sh "$AMBIENTE" "$VERSION"` (solo en la rama `alejandro`) | `reports/despliegue.log` archivado |

### Umbrales de bloqueo y justificación

| Hallazgo | ¿Bloquea? | Justificación |
|---|---|---|
| Cualquier prueba fallida | **Sí** (tolerancia 0) | Cada prueba es un control ASVS. Una prueba fallida significa un control incumplido, como el IDOR de la sección 6. |
| ESLint nivel *error* (eval, child_process, regex inseguras, require dinámico, variables sin uso…) | **Sí** | Son patrones explotables o errores de código. Los *warnings* se publican sin bloquear: los 4 actuales son lecturas de archivos con rutas internas fijas (`db.js`, migraciones), revisadas como falsos positivos. |
| `npm audit` **HIGH o CRITICAL** en dependencias de producción | **Sí** | Son vulnerabilidades con impacto alto publicadas en GitHub Advisories. Las MODERATE/LOW quedan en el reporte JSON sin bloquear, para no detener el flujo por avisos sin explotación práctica en este contexto. Se excluyen las dependencias de desarrollo porque no llegan a producción. |
| Secreto detectado por gitleaks en cualquier commit | **Sí** | Una credencial en Git queda expuesta para siempre en el historial. |
| `AKIA…`, `JWT_SECRET`, `PGPASSWORD`, `ADMIN_PASSWORD` o una clave privada dentro de `frontend/dist` | **Sí** | Todo lo que va en el bundle de React es público. |
| Falla del despliegue o de la verificación de versión | **Sí** (el build termina en FAILURE) | El script devuelve un código distinto de 0. |

El bloqueo es **observable**: si falla una etapa, Jenkins marca las siguientes como *skipped*, el despliegue no se ejecuta y el log termina con `BLOQUEADO: la versión <sha> no se desplegó`.

### Ejecuciones registradas

| Build | Commit | Resultado | Motivo |
|---|---|---|---|
| #1 | `4a033b6` | ❌ FAILURE | **npm audit**: `react-router` 6.30 con vulnerabilidad HIGH (GHSA-wrjc-x8rr-h8h6, *open redirect*). Bloqueo real. |
| #2 | `0517d25` | ⏹ ABORTED | Todas las etapas OK; durante el despliegue, la política de escalado devolvió la capacidad de 4 a 2 (ver 10.2). |
| #3 | `1e413b0` | ✅ SUCCESS | Primer despliegue completo desde Jenkins (3 min 16 s). |
| **#4** | **`c25cac5`** | ❌ **FAILURE** | **Demo de bloqueo**: falla la prueba ASVS 8.2.2 (sección 6). |
| **#5** | **`e931ea8`** | ✅ **SUCCESS** | **Demo de corrección**: 14/14 pruebas, desplegado y verificado (3 min 10 s). |

## 4.5 Script de despliegue (`scripts/desplegar.sh`)

**Uso:** `scripts/desplegar.sh <ambiente> <version>`

| Parámetro | Descripción | Validación |
|---|---|---|
| `ambiente` | Nombre de `infra/aws/ambientes/<ambiente>.env` (ASG, Target Group, prefijo SSM, URL pública) | `^[a-z0-9-]+$` y el archivo debe existir |
| `version` | SHA completo del commit a publicar | `^[0-9a-f]{40}$` y el commit debe existir en el repositorio |

**Pasos:**

1. **Prerrequisitos**: identidad AWS (`sts get-caller-identity`), existencia del ASG, del Target Group y de los parámetros SSM. Si falta algo, sale con **código 2**.
2. Imprime la **versión anterior** registrada y el comando para volver a ella.
3. Registra la versión en SSM: `/pnk/app/APP_VERSION = <sha>`.
4. **Reemplazo progresivo** (AWS Academy bloquea `StartInstanceRefresh` por SCP):
   - sube mínimo, deseado y máximo del ASG a **2N**;
   - comprueba que la capacidad quedó aplicada (si no, código 1);
   - las instancias nuevas leen `APP_VERSION` en su *user-data*, clonan ese commit y construyen las imágenes;
   - espera a que **N instancias nuevas estén `healthy`** en el Target Group (máximo 45 min; si se agota, restaura la capacidad y sale con código 1);
   - vuelve a **N** con la política `OldestInstance`, que retira las antiguas con *connection draining*.
5. **Verificación por el dominio**: exige **10 respuestas consecutivas** de `https://alejtp.dpdns.org/api/version` con exactamente el SHA desplegado, y que `/api/health` responda `"estado":"ok"`. Si no, **código 1**.

| Código de salida | Significado |
|---|---|
| 0 | Desplegado y verificado |
| 1 | Falló el despliegue, la capacidad, la salud o la verificación de versión |
| 2 | Parámetros inválidos o faltan recursos previos |

**Recursos de AWS que deben existir antes de ejecutarlo** (los crea `infra/aws/aws.sh crear`):

- VPC con al menos 2 subredes en zonas distintas.
- Security Groups `pnk-alb-sg`, `pnk-app-sg` y `pnk-rds-sg`.
- RDS `pnk-db` Multi-AZ con su *DB subnet group*.
- Parámetros SSM `/pnk/app/PGHOST`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `COOKIE_SECURE` y `APP_VERSION`.
- Launch Template `pnk-lt` con perfil de instancia, IMDSv2 y *user-data*.
- Target Group `pnk-tg`, ALB `pnk-alb` con listeners 443/80 y certificado ACM.
- Auto Scaling Group `pnk-asg` y su política de CPU.
- Registro DNS en Cloudflare.

## 4.6 Credenciales y secretos

**Identidad de Jenkins en AWS.** Jenkins corre en la EC2 `pnk-jenkins` (us-east-1d), con el perfil de instancia **`arn:aws:iam::528782177926:instance-profile/LabInstanceProfile`** (evidencia 17), que asume el rol **`LabRole`**. El AWS CLI obtiene credenciales **temporales** del servicio de metadatos (IMDSv2 obligatorio, *hop limit* 2 para que el contenedor de Jenkins pueda usarlo). **No hay claves de acceso guardadas** en Jenkins, en Git ni en variables. El log de cada despliegue muestra la identidad: `arn:aws:sts::528782177926:assumed-role/LabRole/i-0c6a33b0f80ea0531`.

**Permisos.** En AWS Academy no se pueden crear roles propios, así que `LabRole` es un rol amplio limitado por políticas de control de servicio (SCP) del laboratorio; por ejemplo, se observó que `autoscaling:StartInstanceRefresh` está denegado. Los permisos que el despliegue **realmente necesita** se documentan como política de mínimo privilegio en `infra/jenkins/politica-minima-jenkins.json`:

- `ssm:GetParameter` y `ssm:PutParameter` solo sobre `/pnk/app/APP_VERSION`, más `GetParameter` sobre `/pnk/app/PGHOST`;
- `autoscaling:DescribeAutoScalingGroups` y `UpdateAutoScalingGroup`;
- `elasticloadbalancing:DescribeTargetGroups` y `DescribeTargetHealth`;
- `sts:GetCallerIdentity`.

Esa política es la que se aplicaría en una cuenta propia.

**Entrega de secretos a Node.js.**

1. `aws.sh` genera contraseñas aleatorias y las guarda como **SecureString** (cifradas con KMS) en `/pnk/app/*`.
2. Al arrancar, cada EC2 las lee con su rol (`user-data.sh`) y escribe un `.env` con `umask 077` (solo root).
3. Docker Compose las pasa como variables de entorno al contenedor `backend`.

Node las lee en `backend/src/config.js`, que exige `JWT_SECRET` de al menos 32 caracteres. El contenedor frontend no recibe ningún secreto.

| Revisión | Resultado |
|---|---|
| Git | `gitleaks detect` sobre todo el historial en cada build: *"23 commits scanned … no leaks found"* (build #1). `.env`, `config.env`, `.estado` y `certs/` están en `.gitignore`. |
| Paquete React | La etapa 5 busca credenciales en `frontend/dist` y bloquea si encuentra alguna. El frontend solo usa rutas relativas `/api`. |
| Registros del pipeline | `desplegar.sh` usa `set +x` y nunca imprime valores de SSM; el PostgreSQL de pruebas usa una clave desechable. El logger de la API descarta claves con `pass`, `token`, `secret`, `hash` o `cookie` y anonimiza correos e IP (prueba 5.6). |

# 5. Pruebas de seguridad (OWASP ASVS 5.0.0)

Las pruebas están en `backend/test/` y corren en cada build contra un PostgreSQL real recreado desde las migraciones. Cada una guarda su petición y respuesta en `backend/reports/evidencia/*.json`, que Jenkins archiva. **Resultado en el build #5: 14 de 14 aprobadas.**

| # | Control | Requisito específico aplicado | Archivo de prueba | Casos | Estado |
|---|---|---|---|---|---|
| 5.1 | Validación en el servidor | **2.2.2** | `01_validacion_servidor.test.js` | 3 | Aprobado |
| 5.2 | Consultas seguras | **1.2.4** | `02_consultas_seguras.test.js` | 2 | Aprobado |
| 5.3 | Autorización (V8) | **8.2.2** (datos) y **8.2.1** (funciones) | `03_autorizacion.test.js` | 3 | Aprobado tras corrección |
| 5.4 | Autenticación y sesión (V6, V7) | **7.4.1**, **7.3.2**, **6.3.8**, **3.3.4** | `04_sesion.test.js` | 3 | Aprobado |
| 5.5 | Manejo de errores | **16.5.1** | `05_manejo_errores.test.js` | 2 | Aprobado |
| 5.6 | Registro de eventos | **16.3.1** (y 16.2.5) | `06_registro_eventos.test.js` | 1 | Aprobado |

## 5.1 Validación en el servidor — ASVS 2.2.2

| Campo | Detalle |
|---|---|
| Requisito | 2.2.2: la validación de entrada se aplica en una capa de servicio de confianza; la validación del cliente no es un control de seguridad. |
| Componente | `POST /api/admin/items` — esquema zod en `backend/src/routes/admin.js`, línea 125: `puntuacion: z.coerce.number().int().min(0).max(5)`; `precio` entero ≥ 0 |
| Precondiciones | BD recreada desde las migraciones; sesión de administrador; categoría 3 existente |
| Datos de prueba | Permitido: `{nombre:"Prueba rango válido", precio:3990, puntuacion:5}` · Fuera de rango: `{…, puntuacion:9}` · `{precio:-100}` |
| Pasos | 1) POST con el valor permitido. 2) POST con `puntuacion: 9`. 3) Contar en la BD las filas con ese nombre. 4) POST con precio negativo. |
| Resultado esperado | 201 para el permitido; 400 para los fuera de rango, sin filas guardadas |
| Resultado observado | **201**, con el ítem creado (`puntuacion: 5`). **400** `{"error":"Datos no válidos","detalles":[{"campo":"puntuacion","mensaje":"Too big: expected number to be <=5"}]}` y `filas_guardadas: 0`. Precio negativo: **400**. |
| Estado | **Aprobado** |
| Evidencia | `2.2.2-permitido.json`, `2.2.2-rechazado.json`; Jenkins #5, *Test Result* |

## 5.2 Consultas seguras — ASVS 1.2.4

| Campo | Detalle |
|---|---|
| Requisito | 1.2.4: las consultas a la base de datos usan parametrización u otra protección contra inyección. |
| Componente | **`backend/src/routes/publico.js`, línea 21**, en la consulta real del listado público: `AND ($1::text IS NULL OR r.nombre ILIKE '%' \|\| $1 \|\| '%')` con `[q]` como parámetro. El driver `pg` envía el valor por separado del SQL. |
| Precondiciones | Se crea desde la API el restaurante **`La Pica d'Armando`**, calle **`O'Higgins`** (ambos con apóstrofo) |
| Datos de prueba | Legítimo: `q = d'Armando` · Malicioso: `q = ' OR '1'='1` |
| Pasos | 1) `GET /api/restaurantes?q=d'Armando`. 2) `GET /api/restaurantes?q=' OR '1'='1`. |
| Resultado esperado | 1) 200 con exactamente ese restaurante. 2) 200 con 0 resultados: el texto se trata como dato. |
| Resultado observado | 1) **200**, 1 resultado: `"nombre":"La Pica d'Armando","calle":"O'Higgins"`. 2) **200**, `[]`. |
| Estado | **Aprobado** |
| Evidencia | `1.2.4-apostrofo.json`, `1.2.4-inyeccion.json`; el sitio público muestra "La Pica de Armando" (evidencia 02) |

Todas las consultas del backend usan `$n`. Las únicas partes dinámicas del CRUD genérico (`admin.js`) son nombres de tabla y columna tomados de **listas blancas** fijas en el código, nunca de la petición.

## 5.3 Autorización — ASVS V8 (8.2.2 y 8.2.1)

| Campo | Detalle |
|---|---|
| Requisito aplicado | **8.2.2**: el acceso a datos específicos se restringe a quien tiene permiso sobre ese registro, para mitigar IDOR/BOLA. **8.2.1**: el acceso a funciones se restringe a consumidores con permisos explícitos. |
| Componente | `GET`/`DELETE /api/carrito/:id`: `backend/src/routes/carrito.js`, línea 58 (`WHERE ci.id = $1 AND ci.usuario_id = $2`) y línea 68. Rutas `/api/admin/*`: `requiereAdmin` en `admin.js`, línea 11. |
| Precondiciones | Dos cuentas del **mismo rol** `cliente`: `cliente1@prueba.cl` y `cliente2@prueba.cl`. cliente1 agrega el ítem 5 a su carrito (línea id 1). |
| Pasos | 1) cliente1 hace `GET /api/carrito/1`. 2) cliente2 hace `GET /api/carrito/1` y `DELETE /api/carrito/1`. 3) Se verifica en la BD que la línea sigue existiendo. 4) cliente1 hace `POST /api/admin/restaurantes` y `GET /api/admin/usuarios`. |
| Resultado esperado | 1) 200. 2) 404 y 404, igual que un registro inexistente, para no revelar datos ajenos. 3) La línea existe. 4) 403 y 403. |
| Resultado observado | 1) **200** `{"id":1,"restaurante":"Afríca Restobar","nombre":"Lomo a lo Pobre","precio":12500…}`. 2) **404** `{"error":"No encontrado"}` en ambos casos. 3) `registro_sigue_existiendo: true`. 4) **403** `{"error":"Acceso no autorizado"}` en ambos casos. |
| Estado | **Aprobado** en `e931ea8` (Jenkins #5). **Falló** en `c25cac5` (Jenkins #4): defecto corregido, ver abajo. |
| Evidencia | `V8-propio.json`, `V8-ajeno.json`, `V8-otro-rol.json`; logs de Jenkins #4 y #5 |

**Defecto corregido (IDOR).**

| Campo | Detalle |
|---|---|
| Commit con defecto | `c25cac5`: *"feat(carrito): detalle de la línea con el nombre del restaurante"* |
| Causa | Al agregar el `JOIN restaurantes` se reescribió la consulta y se perdió la condición `AND ci.usuario_id = $2`. Cualquier cliente autenticado podía leer la línea de carrito de otra cuenta cambiando el número en la URL (`/api/carrito/1`, `/2`…). |
| Detección | Jenkins **#4**, etapa 3: `✖ ASVS 8.2.2 - cliente2 no puede leer ni borrar el registro de cliente1` — `AssertionError: 200 !== 404` (`03_autorizacion.test.js:34`). Las otras 13 pruebas pasaron. Análisis, compilación y despliegue se omitieron. |
| Corrección | Commit `e931ea8`: restablece `WHERE ci.id = $1 AND ci.usuario_id = $2` con `[req.params.id, req.usuario.id]` y conserva la nueva funcionalidad (nombre del restaurante). |
| Repetición de la prueba | Jenkins **#5**: `✔ ASVS 8.2.2 - cliente2 no puede leer ni borrar el registro de cliente1` — **14/14**. La prueba queda en la suite como **prueba de regresión** para cada commit futuro. |

## 5.4 Autenticación y sesión — ASVS V6 y V7

**Requisitos específicos aplicados:**

- **7.4.1**: al cerrar sesión o al vencer, la sesión no puede volver a usarse; con tokens autocontenidos hace falta una lista de revocación.
- **7.3.2**: tiempo de vida máximo absoluto.
- **6.3.8**: no se puede deducir si un usuario existe a partir de un intento fallido.
- **3.3.4**: el token de sesión va en una cookie `HttpOnly`.

Además, **7.4.2**: desactivar una cuenta revoca todas sus sesiones (`admin.js`, `DELETE /api/admin/usuarios/:id`).

**Política de tokens del diseño:**

| Aspecto | Implementación |
|---|---|
| Formato | JWT HS256 con `sub`, `rol` y **`jti`** (UUID aleatorio), firmado con `JWT_SECRET` desde SSM |
| Transporte | Cookie `pnk_token` con `HttpOnly`, `SameSite=Strict`, `Path=/` y `Secure` en AWS (`COOKIE_SECURE=true`) |
| Vigencia | **2 horas** absolutas (`exp` del JWT, `Max-Age=7200` y `expira` en la tabla `sesiones`) |
| Invalidación | Cada login crea una fila en `sesiones`. En **cada** petición, `usuarioOpcional` exige que el `jti` exista, no esté revocado ni vencido y que el usuario siga activo. El **logout** marca `revocada = now()`, así que el token deja de servir aunque alguien lo haya copiado. |

| Campo | Detalle |
|---|---|
| Componente | `backend/src/middleware/auth.js` (`emitirToken`, `revocarSesion` en la línea 33, `usuarioOpcional` en la línea 43); `backend/src/routes/auth.js` |
| Operación protegida | `GET /api/carrito?restaurante=1` |
| Pasos | 1) Sin sesión. 2) Login de cliente1 (se guarda la cookie). 3) Con sesión. 4) Logout. 5) Mismo navegador tras el logout. 6) **Otro cliente reutiliza la cookie copiada antes del logout.** 7) Sesión de cliente2 con `expira` en el pasado. 8) Login con clave incorrecta de un usuario existente y de uno inexistente. |
| Esperado | 1) 401. 3) 200. 5) 401. 6) 401. 7) 401. 8) Respuestas idénticas. |
| Observado | 1) **401** "Debe iniciar sesión". 2) 200 y cookie `HttpOnly; SameSite=Strict; Max-Age=7200`. 3) **200**. 4) 200. 5) **401**. 6) **401**, token invalidado en el servidor. 7) **401**. 8) Ambos **401** `{"error":"Credenciales incorrectas"}`, sin diferencias. |
| Contraste con la política | Coincide: la vigencia de 2 h se respeta (paso 7) y el logout invalida el token antes de su `exp` (paso 6). Sin la tabla `sesiones`, el paso 6 habría dado 200. Esta mejora se incorporó en esta entrega. |
| Estado | **Aprobado** |
| Evidencia | `V6-V7-sesion.json`; log de Jenkins: evento `{"evento":"logout","resultado":"sesion_revocada"}` |

En la prueba local la cookie no lleva `Secure` porque corre por HTTP. En AWS sí la lleva (`COOKIE_SECURE=true` en SSM). Como mejora pendiente queda usar el prefijo `__Host-` en el nombre de la cookie (ASVS 3.3.1).

## 5.5 Manejo de errores — ASVS 16.5.1

| Campo | Detalle |
|---|---|
| Requisito | 16.5.1: ante un error inesperado o sensible se devuelve un mensaje genérico, sin trazas, consultas, claves ni tokens. |
| Componente | **Manejador global de errores: `backend/src/app.js`, líneas 65 – 74**. Registra en el log una referencia aleatoria, la ruta, el método y el código del error, y responde `500 {"error":"Ocurrió un error interno…","ref":"<ref>"}`. |
| Precondiciones | Prueba de integración que reemplaza `pool.query` por una función que lanza `Error('connect ECONNREFUSED 10.0.1.25:5432 user=pnkadmin password=SuperSecreta123 at … /app/src/db.js:20')` |
| Pasos | 1) `GET /api/restaurantes` con la BD "caída". 2) Revisar la respuesta y el log del servidor. 3) `GET /api/health`. |
| Esperado | 500 con solo `error` y `ref`, sin la contraseña, la IP, la ruta del archivo, `ECONNREFUSED`, `stack` ni SQL; el log tampoco guarda la credencial. `/api/health` responde 503. |
| Observado | **500** `{"error":"Ocurrió un error interno. Intente nuevamente más tarde.","ref":"rx4r2d97"}`. Log: `{"nivel":"error","evento":"error_no_controlado","ref":"rx4r2d97","ruta":"/api/restaurantes","metodo":"GET","codigo":"ECONNREFUSED","tipo":"Error"}`, **sin** el mensaje que contenía la contraseña. Health: **503** `{"estado":"sin-bd"}`. |
| Estado | **Aprobado** |
| Evidencia | `16.5.1-fallo-bd.json` |

La referencia (`ref`) permite que soporte encuentre el detalle en el log sin exponerlo al cliente.

## 5.6 Registro de eventos — ASVS 16.3.1

| Campo | Detalle |
|---|---|
| Requisito | 16.3.1: se registran las operaciones de autenticación, exitosas y fallidas. Complementa 16.2.5: no se registran credenciales y los datos sensibles se enmascaran. |
| Componente | `backend/src/logger.js` (JSON por línea, anonimiza el correo como `c***@dominio` y trunca la IP al último octeto; descarta claves con `pass`, `token`, `secret`, `hash`, `cookie` o `authorization`); `backend/src/routes/auth.js`, líneas 44 y 48. |
| Pasos | 1) Login correcto de cliente1. 2) Login de cliente1 con `ClaveEquivocada!`. 3) Capturar el registro y buscar secretos. |
| Esperado | Dos eventos `login` con fecha, resultado `exitoso`/`fallido` y usuario anonimizado, sin contraseñas, correo completo, token ni hash. |
| Observado | Extracto anonimizado: |

```json
{"ts":"2026-12-03T23:54:02.425Z","nivel":"info","evento":"login","usuario":"c***@prueba.cl","ip":"127.0.0.0","resultado":"exitoso","usuario_id":3,"rol":"cliente"}
{"ts":"2026-12-03T23:54:02.436Z","nivel":"warn","evento":"login","usuario":"c***@prueba.cl","ip":"127.0.0.0","resultado":"fallido","motivo":"clave_incorrecta"}
```

La prueba confirma que el texto del registro **no** contiene `Cliente1-2026`, `ClaveEquivocada!`, `cliente1@prueba.cl`, `pnk_token` ni `$2b$`. **Estado: Aprobado.** Evidencia: `16.3.1-registro.json` y los mismos eventos en los logs de Jenkins #4 y #5.

El motivo detallado (`clave_incorrecta`, `usuario_inexistente`) solo existe en el log interno; el cliente siempre recibe el mismo mensaje (6.3.8).

## 5.7 Otros defectos detectados y corregidos

| Defecto | Detección | Commit con el defecto | Corrección | Repetición |
|---|---|---|---|---|
| `react-router-dom` 6.30.6 (react-router), HIGH: *open redirect* (GHSA-wrjc-x8rr-h8h6), ReDoS y otros | Jenkins #1, `npm audit --audit-level=high` | `4a033b6` | `0517d25` → `react-router-dom` 7.18.7 | Jenkins #2/#3: `found 0 vulnerabilities` |
| `zod` 3.x, HIGH (GHSA-mrhx-c7xc-m3w5) | `npm audit` local al definir el umbral | antes de `1208f35` | `1208f35` → zod 4.6.7 | Jenkins #1: backend `found 0 vulnerabilities` |
| JWT válido después del logout (no cumplía 7.4.1) | Revisión del diseño (Eval. 3) | `c8f34f0` | `1208f35` (tabla `sesiones`) | Prueba 5.4, paso 6 |

# 6. Demostración: bloqueo y corrección

Las dos ejecuciones usan **el mismo Jenkinsfile, los mismos umbrales y los mismos parámetros** (`AMBIENTE=pruebas`, `DESPLEGAR=true`).

## 6.1 Ejecución 1 — Jenkins #4, commit `c25cac5` (BLOQUEADO)

| Etapa | Resultado |
|---|---|
| 1. Obtener commit | `c25cac5db7dc79550adcb11b596fbe6c1b49d2ef`, *"feat(carrito): detalle de la línea con el nombre del restaurante"* |
| 2. Instalar dependencias | OK |
| 3. Pruebas | **FALLÓ**: 13 aprobadas, 1 fallida |
| 4. Análisis | Omitida (*skipped due to earlier failure*) |
| 5. Compilación | Omitida |
| 6. Despliegue | **Omitida** |
| Mensaje final | `BLOQUEADO: la versión c25cac5db7dc79550adcb11b596fbe6c1b49d2ef no se desplegó.` |

**Control fallido:** ASVS **8.2.2**. Extracto del log:

```text
20:08:08  ✖ ASVS 8.2.2 - cliente2 no puede leer ni borrar el registro de cliente1 (14.548896ms)
20:08:11  ℹ tests 14   ℹ pass 13   ℹ fail 1
20:08:11  test at test/03_autorizacion.test.js:25:1
20:08:11    AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
20:08:11    200 !== 404
          Stage "6. Despliegue" skipped due to earlier failure(s)
20:08:13  BLOQUEADO: la versión c25cac5db7dc79550adcb11b596fbe6c1b49d2ef no se desplegó.
Finished: FAILURE
```

Después del bloqueo, `https://alejtp.dpdns.org/api/version` seguía publicando **`1e413b0…`**, la versión anterior (evidencia 08): el defecto no llegó al ambiente.

![Jenkins Stage View: #4 bloqueado en "3. Pruebas"](../evidencia/07-jenkins-stage-view-build4-bloqueado.png)

## 6.2 Ejecución 2 — Jenkins #5, commit `e931ea8` (CORREGIDO Y DESPLEGADO)

**Cambio de código.** En `backend/src/routes/carrito.js` se restableció la condición de pertenencia:

```diff
-        WHERE ci.id = $1`,
-      [req.params.id]
+        WHERE ci.id = $1 AND ci.usuario_id = $2`,
+      [req.params.id, req.usuario.id]
```

| Etapa | Resultado |
|---|---|
| 3. Pruebas | **14/14**: `✔ ASVS 8.2.2 - cliente2 no puede leer ni borrar el registro de cliente1` |
| 4. Análisis | ESLint 0 errores · npm audit 0 vulnerabilidades · gitleaks sin fugas |
| 5. Compilación | Bundle sin secretos e imágenes construidas |
| 6. Despliegue | **3 min 10 s**: 2 instancias nuevas sanas, antiguas retiradas, versión verificada |

Extracto del log de Jenkins #5 (completo en `docs/evidencia/15-jenkins-build5-OK-e931ea8.txt`):

```text
20:15:18  ✔ ASVS 8.2.2 - cliente2 no puede leer ni borrar el registro de cliente1 (15.206852ms)
20:15:21  ℹ tests 14   ℹ pass 14   ℹ fail 0
20:15:29  INF 28 commits scanned. ... no leaks found          (gitleaks)
20:15:30  found 0 vulnerabilities                              (npm audit backend y frontend)
20:15:33  Bundle de React sin secretos
20:15:35  [23:15:35] Identidad AWS: arn:aws:sts::528782177926:assumed-role/LabRole/i-0c6a33b0f80ea0531
20:15:40  [23:15:39] Versión anterior registrada: 1e413b03a975b209802606307072f59efc3a4bec
20:15:40  [23:15:39] Para volver atrás: scripts/desplegar.sh pruebas 1e413b03a975b209802606307072f59efc3a4bec
20:15:42  [23:15:42] Instancias actuales (2): i-05aca7341a3b0d836 i-0be35782417190266
20:15:42  [23:15:42] Lanzando 2 instancias nuevas con la versión e931ea8… (capacidad 2 -> 4)
20:18:30  [23:18:24] Instancias nuevas sanas en el balanceador: 2 de 2
20:18:30  [23:18:24] Retirando las 2 instancias antiguas (capacidad 4 -> 2, política OldestInstance)
20:18:44      i-0e02eab6a9b73d032 healthy · i-0be35782417190266 draining
20:18:44      i-0b335ce21c2bcf8ea healthy · i-05aca7341a3b0d836 draining
20:18:44  [23:18:44] DESPLIEGUE CORRECTO: https://alejtp.dpdns.org publica la versión e931ea88839f56c7dc5d6085de6236a6501fc1f1
20:18:45  PUBLICADO: versión e931ea88839f56c7dc5d6085de6236a6501fc1f1 en ambiente pruebas
Finished: SUCCESS
```

**Verificación desde el dominio:**

```text
GET https://alejtp.dpdns.org/api/version
{"version":"e931ea88839f56c7dc5d6085de6236a6501fc1f1","instancia":"i-0b335ce21c2bcf8ea"}
```

![Jenkins: build #5 con todas las etapas en verde](../evidencia/09-jenkins-build5-e931ea8-desplegado.png)

![Versión publicada en el dominio tras el build #5](../evidencia/10-version-e931ea8-publicada.png)

## 6.3 Trazabilidad

| Defecto | Commit | Ejecución | Control | Versión publicada después |
|---|---|---|---|---|
| IDOR en `GET /api/carrito/:id` | `c25cac5` | Jenkins #4 — FAILURE en "3. Pruebas" | ASVS 8.2.2 | `1e413b0` (sin cambios) |
| Corrección del IDOR | `e931ea8` | Jenkins #5 — SUCCESS | ASVS 8.2.2 (regresión OK) | **`e931ea8`** |

**Enlaces de Jenkins:**

- `http://<IP-Jenkins>:8080/job/pnk-pipeline/4/console`
- `http://<IP-Jenkins>:8080/job/pnk-pipeline/5/console`

El servidor Jenkins solo es accesible desde la IP del alumno, y su IP pública cambia en cada sesión de AWS Academy. Por eso los **registros completos** de ambas ejecuciones se adjuntan en el repositorio, en `docs/evidencia/` (`06-jenkins-build4-BLOQUEADO-c25cac5.txt` y `15-jenkins-build5-OK-e931ea8.txt`).

# 7. Continuidad de la aplicación

| Aspecto | Detalle |
|---|---|
| Script | `scripts/prueba-continuidad.sh https://alejtp.dpdns.org 60`, ejecutado desde AWS CloudShell |
| Ruta consultada | `GET https://alejtp.dpdns.org/api/health?t=<nanosegundos>`: pasa por Cloudflare, ALB, Nginx y **Node.js**, y ejecuta `SELECT 1` en RDS. Responde con `Cache-Control: no-store` y el parámetro único evita cualquier caché. |
| Frecuencia | 1 solicitud por segundo, timeout de 5 s |
| Retiro controlado | `elbv2 deregister-targets` de `i-0b335ce21c2bcf8ea` a las **23:26:29 UTC** (*connection draining* de 30 s). Durante la prueba el ASG usa *health check* EC2 para no reemplazar la instancia. |
| Restitución | `elbv2 register-targets` a las **23:27:33 UTC**; `healthy` a las 23:27:41 UTC. Luego se restaura el tipo de *health check* ELB. |
| Estado inicial | `i-0b335ce21c2bcf8ea healthy; i-0e02eab6a9b73d032 healthy` |

| Fase | Intervalo (UTC) | Solicitudes | Errores | Respondió `…0b335` | Respondió `…0e02e` |
|---|---|---|---|---|---|
| ANTES | 23:25:26 – 23:26:28 | 57 | **0** | 28 | 29 |
| DURANTE | 23:26:29 – 23:27:41 | 66 | **0** | 4 | 62 |
| DESPUES | 23:27:42 – 23:28:41 | 56 | **0** | 28 | 28 |
| **Total** | 3 min 15 s | **179** | **0** | | |

- **Interrupción: ninguna**. Hubo 0 respuestas distintas de 200, así que la duración de la interrupción fue 0 s.
- Latencia promedio de **82 ms** y máxima de **215 ms**, sin aumento durante el retiro.
- Durante el retiro, la instancia `…0b335` respondió 2 veces mientras se drenaban sus conexiones (23:26:31 y 23:26:33) y 2 veces tras restituirla (23:27:38 y 23:27:41). Entre 23:26:34 y 23:27:37, **63 solicitudes seguidas fueron atendidas solo por `…0e02e`**.
- El registro segundo a segundo está en `docs/evidencia/continuidad-20261203-232524.csv`.

![Resumen de la prueba de continuidad](../evidencia/11-prueba-continuidad-resumen.png)

# 8. Protección y disponibilidad de RDS

| Configuración | Valor observado (`scripts/evidencia-rds.sh`) |
|---|---|
| Instancia | `pnk-db`, PostgreSQL **18.3**, `db.t3.micro`, estado `available` |
| **Multi-AZ** | **True**: primaria en **us-east-1d**, réplica en espera síncrona en **us-east-1b** |
| **Acceso público** | **False**: el endpoint `pnk-db.cljru8qg0sb0.us-east-1.rds.amazonaws.com` solo resuelve a IP privadas de la VPC |
| Cifrado en reposo | **True** (KMS) |
| Cifrado en tránsito | La API se conecta con TLS (`PGSSL=true`) |
| **Regla de ingreso** | SG `sg-05d9837743a83416b`: TCP **5432** con origen **`sg-0eaa83f9bec99729c`** (SG de la aplicación). **Origen_CIDR: None**, así que no hay ningún rango de IP permitido. |
| Respaldo | Retención automática de 1 día |

![Evidencia de la configuración de RDS](../evidencia/12-rds-multiaz-sin-acceso-publico.png)

**Escritura y lectura con datos ficticios.** Desde el panel de administración (`https://alejtp.dpdns.org/admin`) se creó el restaurante **"Restaurante Prueba RDS"** (RUT `11111111-1`, teléfono `999999999`, `Calle Ficticia #123`, La Serena), que quedó con id 8 en las tablas `restaurantes` y `direcciones` de RDS. Luego apareció en el listado público, que lo lee con `GET /api/restaurantes`. Como el registro se escribió por una instancia y se leyó desde el dominio balanceado, también queda demostrado que todas las instancias comparten la misma base.

![Escritura: registro creado en el panel](../evidencia/13-rds-escritura-panel-admin.png)

![Lectura: registro visible en el sitio público](../evidencia/14-rds-lectura-sitio-publico.png)

La conmutación por error (*failover*) de RDS es opcional y no se ejecutó.

# 9. Guía reproducible de despliegue

## 9.1 Prerrequisitos

1. Cuenta de **AWS Academy Learner Lab** iniciada (región **us-east-1**) y **AWS CloudShell** abierto. Alternativa: AWS CLI v2 con las credenciales de *AWS Details*.
2. Repositorio **público** en GitHub con la rama a desplegar.
3. Dominio administrado en **Cloudflare**.
4. Herramientas: `bash`, `git`, `openssl` y `curl` (incluidas en CloudShell).

## 9.2 Infraestructura (una sola vez)

```bash
git clone -b alejandro https://github.com/Alejtp/Desarrollo-Seguro-IND.git
cd Desarrollo-Seguro-IND
cp infra/aws/config.env.example infra/aws/config.env   # REPO_URL, BRANCH, MULTI_AZ=true
# (opcional) Cloudflare Origin Certificate en infra/aws/certs/cert.pem y key.pem
./deploy.sh aws               # = infra/aws/aws.sh crear: SG, RDS Multi-AZ, SSM, LT, TG, ALB, ASG
MI_IP=203.0.113.10 ./deploy.sh jenkins   # servidor Jenkins (IP ficticia de ejemplo)
```

**Cloudflare (manual):**

1. Agregar el dominio (plan Free) y delegar los nameservers.
2. Crear `CNAME @ → <DNS del ALB>` con proxy activado.
3. En *SSL/TLS → Origin Server*, crear el certificado de origen y copiarlo a `infra/aws/certs/`.
4. Volver a ejecutar `./deploy.sh aws`.
5. Poner el modo **Full (strict)** y activar *Always Use HTTPS*.
6. Editar `URL_PUBLICA` en `infra/aws/ambientes/pruebas.env`.

**Jenkins:**

1. Desbloquear con la clave de `infra/jenkins/crear-jenkins.sh clave`.
2. Crear el trabajo *Pipeline* `pnk-pipeline`: *Pipeline script from SCM*, repositorio, rama `*/alejandro`, `Jenkinsfile`.

## 9.3 Despliegue de una versión

| Ítem | Valor |
|---|---|
| Ruta del script | `scripts/desplegar.sh` (también `./deploy.sh desplegar …`) |
| Parámetros | `<ambiente>` (`pruebas`) y `<version>` (SHA de 40 caracteres) |
| Quién lo ejecuta | Jenkins, etapa 6 (`./scripts/desplegar.sh "$AMBIENTE" "$VERSION"`), o el operador desde CloudShell |

**Ejemplo con valores ficticios:**

```bash
./scripts/desplegar.sh pruebas 0123456789abcdef0123456789abcdef01234567
echo "código de salida: $?"     # 0 = OK · 1 = falló despliegue/verificación · 2 = parámetros o prerrequisitos
```

## 9.4 Comprobación de la versión

```bash
curl -s https://alejtp.dpdns.org/api/version
# {"version":"<sha de 40 caracteres>","instancia":"i-…"}
aws ssm get-parameter --name /pnk/app/APP_VERSION --query Parameter.Value --output text
```

El script hace esta comprobación automáticamente: 10 respuestas consecutivas iguales.

## 9.5 Volver a la versión anterior

Al comenzar, el script imprime la versión anterior y el comando exacto. Por ejemplo, en el despliegue manual del 03-12:

```text
[20:04:11] Versión anterior registrada: alejandro
[20:04:11] Para volver atrás: scripts/desplegar.sh pruebas alejandro
```

**Procedimiento:**

```bash
./scripts/desplegar.sh pruebas <sha-anterior>
# ejemplo ficticio: ./scripts/desplegar.sh pruebas fedcba9876543210fedcba9876543210fedcba98
```

El reemplazo es progresivo: primero levanta las instancias de la versión anterior y después retira las actuales, sin corte. En Jenkins, la alternativa es revertir el commit (`git revert <sha>`) y dejar que el pipeline lo publique con los mismos controles.

## 9.6 Eliminar el ambiente

```bash
./deploy.sh destruir                      # ASG, ALB, TG, LT, RDS, SSM, SG (pide confirmación)
infra/jenkins/crear-jenkins.sh destruir
```

# 10. Problemas encontrados y decisiones

## 10.1 `StartInstanceRefresh` denegado por SCP

Al aplicar la nueva plantilla, AWS respondió `AccessDenied … autoscaling:StartInstanceRefresh … with an explicit deny in a service control policy`. Como no se puede cambiar la política del laboratorio, el script implementa un reemplazo equivalente con operaciones permitidas: duplicar la capacidad, esperar las instancias sanas y reducir con `OldestInstance`.

## 10.2 La política de escalado revertía la capacidad

En el build #2, CloudTrail registró `UpdateAutoScalingGroup desiredCapacity=4` de `LabRole` a las 20:34:11 UTC, **sin error**, pero el ASG no lanzó instancias y volvió a 2. Con poca carga, la política de seguimiento de CPU (50 %) reducía la capacidad deseada antes de que se lanzaran las instancias. Corrección en `1e413b0`: durante el despliegue también se sube el **mínimo** y el script verifica que la capacidad quedó aplicada. Si no, falla de inmediato en vez de esperar 45 minutos.

## 10.3 Archivo de ambiente excluido por `.gitignore`

El patrón `*.env` (que protege los secretos) también excluía `infra/aws/ambientes/pruebas.env`. Se agregó la excepción `!infra/aws/ambientes/*.env`, porque ese archivo no contiene secretos (commit `4a033b6`).

## 10.4 Credenciales de laboratorio revocadas

Al vencer la sesión del Learner Lab, AWS aplica la política `voc-cancel-cred` y CloudShell queda sin permisos. Se resuelve reiniciando el laboratorio y abriendo una consola nueva. Los recursos no se ven afectados, salvo que la IP pública de Jenkins cambia y hay que actualizar la regla de entrada de su Security Group.

# Anexo A — Índice de evidencias (`docs/evidencia/`)

__INDICE__
