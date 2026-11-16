# pnkSecurity Cloud — Cartas digitales

Integrantes del proyecto original: Renato Muñoz, Alejandro Tapia, Sebastian Larraguibel.
Rama de trabajo: **`alejandro`** (basada en la rama `mejoras` de `renato-26/Desarrollo-seguro`).

Reconstrucción del sitio PHP con **React** (mismo diseño), **Node + Express**, **PostgreSQL**, **Docker**,
panel de **administración (CRUD)** y despliegue en **AWS** (RDS + Application Load Balancer + Auto Scaling)
con **Cloudflare** para DNS y HTTPS.

## Inicio rápido

```bash
./deploy.sh local      # Docker: BD + API + frontend en http://localhost  (admin en /admin)
./deploy.sh aws        # AWS: RDS, ALB, Auto Scaling (configurar infra/aws/config.env antes)
./deploy.sh estado     # salud de las instancias y prueba de balanceo
./deploy.sh destruir   # elimina la infraestructura AWS
```

Manual completo (instalación, uso, AWS y Cloudflare): [`docs/Manual_Implementacion_pnkSecurity.pdf`](docs/Manual_Implementacion_pnkSecurity.pdf)
· fuente en [`docs/MANUAL.md`](docs/MANUAL.md).

## Estructura

| Carpeta | Contenido |
|---|---|
| `frontend/` | React + Vite, servido con Nginx (proxy `/api`) |
| `backend/` | API REST Express (auth JWT, carrito, comentarios, CRUD admin) |
| `db/init.sql` | Esquema PostgreSQL migrado desde MySQL + datos de ejemplo |
| `infra/aws/` | Script AWS CLI y user-data de las instancias |
| `legacy/` | Código PHP original con las correcciones VUL-01 a VUL-10 |
