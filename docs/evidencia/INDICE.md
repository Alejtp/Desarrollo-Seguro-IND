# Índice de evidencias (Evaluación 4)

| Archivo | Qué muestra | Fecha |
|---|---|---|
| 01-despliegue-manual-4a033b6.png | scripts/desplegar.sh pruebas 4a033b6… desde CloudShell: reemplazo progresivo 2->4->2 y verificación por https://alejtp.dpdns.org/api/version | 2026-12-03 20:04 UTC |
| 02-sitio-https-dominio.png | Sitio React servido por https://alejtp.dpdns.org (candado HTTPS, Cloudflare proxy) | 2026-12-03 |
| 03-jenkins-creado.png | Creación de la EC2 de Jenkins (puerto 8080 solo desde 181.42.253.45/32) | 2026-12-03 |
| 04-jenkins-build1-bloqueado-npm-audit.txt | Jenkins #1 (4a033b6): 14/14 pruebas OK, ESLint 0 errores, gitleaks sin fugas; BLOQUEADO por npm audit (react-router HIGH GHSA-wrjc-x8rr-h8h6) -> sin compilación ni despliegue | 2026-12-03 20:25 UTC |
| (log) | Jenkins #2 (0517d25): todas las etapas OK hasta Despliegue; abortado: la política de CPU revirtió la capacidad 4->2 (CloudTrail 20:34:11 LabRole sin error). Corregido en commit siguiente | 2026-12-03 20:34 UTC |
| 05-jenkins-stage-view-build3-ok.png | Stage View: #1 bloqueado (npm audit), #2 abortado, #3 (1e413b0) todas las etapas OK y despliegue 3 min 16 s | 2026-12-03 20:59 UTC |
