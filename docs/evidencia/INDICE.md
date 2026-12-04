# Índice de evidencias (Evaluación 4)

| Archivo | Qué muestra | Fecha |
|---|---|---|
| 01-despliegue-manual-4a033b6.png | scripts/desplegar.sh pruebas 4a033b6… desde CloudShell: reemplazo progresivo 2->4->2 y verificación por https://alejtp.dpdns.org/api/version | 2026-12-03 20:04 UTC |
| 02-sitio-https-dominio.png | Sitio React servido por https://alejtp.dpdns.org (candado HTTPS, Cloudflare proxy) | 2026-12-03 |
| 03-jenkins-creado.png | Creación de la EC2 de Jenkins (puerto 8080 solo desde 181.42.253.45/32) | 2026-12-03 |
| 04-jenkins-build1-bloqueado-npm-audit.txt | Jenkins #1 (4a033b6): 14/14 pruebas OK, ESLint 0 errores, gitleaks sin fugas; BLOQUEADO por npm audit (react-router HIGH GHSA-wrjc-x8rr-h8h6) -> sin compilación ni despliegue | 2026-12-03 20:25 UTC |
| (log) | Jenkins #2 (0517d25): todas las etapas OK hasta Despliegue; abortado: la política de CPU revirtió la capacidad 4->2 (CloudTrail 20:34:11 LabRole sin error). Corregido en commit siguiente | 2026-12-03 20:34 UTC |
| 05-jenkins-stage-view-build3-ok.png | Stage View: #1 bloqueado (npm audit), #2 abortado, #3 (1e413b0) todas las etapas OK y despliegue 3 min 16 s | 2026-12-03 20:59 UTC |
| 06-jenkins-build4-BLOQUEADO-c25cac5.txt | DEMO ejecución 1: Jenkins #4 (c25cac5, IDOR en GET /api/carrito/:id). 13/14 pruebas; falla ASVS 8.2.2 (200 !== 404). Análisis, compilación y despliegue omitidos -> BLOQUEADO | 2026-12-03 23:08 UTC |
| 07-jenkins-stage-view-build4-bloqueado.png | Stage View: #4 c25cac5 falla en 3. Pruebas; análisis/compilación/despliegue no se ejecutan | 2026-12-03 23:07 UTC |
| 08-version-sigue-1e413b0-tras-bloqueo.png | https://alejtp.dpdns.org/api/version sigue en 1e413b0 tras el bloqueo (el defecto no llegó al ambiente) | 2026-12-03 |
| 09-jenkins-build5-e931ea8-desplegado.png | DEMO ejecución 2: Jenkins #5 (e931ea8, corrección) todas las etapas OK, despliegue 3 min 10 s | 2026-12-03 23:15 UTC |
| 10-version-e931ea8-publicada.png | https://alejtp.dpdns.org/api/version publica e931ea8 (instancia i-0b335ce21c2bcf8ea) | 2026-12-03 |
| 11-prueba-continuidad-resumen.png | Continuidad por https://alejtp.dpdns.org/api/health: ANTES 57, DURANTE 66, DESPUES 56 solicitudes, 0 errores; retiro de i-0b335ce21c2bcf8ea (deregister) 23:26:29 UTC y restitución 23:27:33 UTC | 2026-12-03 23:25 UTC |
| continuidad-20261203-232524.csv | Registro segundo a segundo de la prueba de continuidad (179 solicitudes, 0 errores, latencia máx. 215 ms) | 2026-12-03 23:25 UTC |
| 12-rds-multiaz-sin-acceso-publico.png | RDS pnk-db PostgreSQL 18.3 db.t3.micro: AccesoPublico False, Cifrado True, MultiAZ True (us-east-1d / us-east-1b); SG sg-05d9837743a83416b solo 5432 desde sg-0eaa83f9bec99729c (app), sin CIDR | 2026-12-03 23:46 UTC |
| 13-rds-escritura-panel-admin.png | Escritura en RDS: "Restaurante Prueba RDS" (id 8, datos ficticios) creado desde el panel admin por https | 2026-12-03 23:50 UTC |
| 14-rds-lectura-sitio-publico.png | Lectura desde RDS: el registro aparece en el listado público de https://alejtp.dpdns.org | 2026-12-03 23:51 UTC |
| 16-asg-zonas-healthcheck-alb.png | ASG: i-04934fa5508220d95 (us-east-1c) e i-08ab187da2eb49c13 (us-east-1f) InService/Healthy; health check HTTP /api/health 200, intervalo 15 s, 2 sanos; ALB internet-facing en 1a/1b/1c/1d/1f | 2026-12-04 00:05 UTC |
| 17-listeners-identidad-jenkins.png | Listeners: 80 redirect, 443 HTTPS ELBSecurityPolicy-TLS13-1-2-2021-06; Jenkins con LabInstanceProfile e IMDSv2 required (us-east-1d) | 2026-12-04 00:05 UTC |
| 15-jenkins-build5-OK-e931ea8.txt | DEMO ejecución 2: log completo de Jenkins #5 (e931ea8): 14/14 pruebas, 0 vulnerabilidades, gitleaks 28 commits sin fugas, bundle sin secretos, despliegue verificado | 2026-12-03 23:15 UTC |
| 18-cloudflare-dominio-activo.png | Cloudflare: alejtp.dpdns.org en estado Activo | 2026-12-04 |
| 19-cloudflare-dns-cname-proxy.png | Cloudflare DNS: CNAME @ -> pnk-alb-1739951203.us-east-1.elb.amazonaws.com y CNAME www, ambos con proxy | 2026-12-04 |
| 20-cloudflare-ssl-full-strict.png | Cloudflare SSL/TLS: modo Completo (estricto); tráfico TLS 1.3 (581) vs HTTP redirigido (55) | 2026-12-04 |
