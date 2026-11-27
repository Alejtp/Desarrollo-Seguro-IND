#!/usr/bin/env bash
# =====================================================================
#  pnkSecurity - Script maestro para levantar todo
#
#   ./deploy.sh local       Levanta BD + backend + frontend con Docker en este equipo
#   ./deploy.sh bajar       Detiene los contenedores locales
#   ./deploy.sh logs        Muestra los logs locales
#   ./deploy.sh aws         Crea toda la infraestructura en AWS (RDS, ALB, Auto Scaling)
#   ./deploy.sh estado      Estado de AWS (instancias, salud, balanceo)
#   ./deploy.sh destruir    Elimina toda la infraestructura de AWS
#   ./deploy.sh jenkins     Crea el servidor Jenkins en una EC2 (MI_IP=<su IP> ./deploy.sh jenkins)
#   ./deploy.sh desplegar <ambiente> <sha>   Publica un commit (lo usa Jenkins)
#
#  Cloudflare (DNS + HTTPS) se configura manualmente: ver docs/MANUAL.md
# =====================================================================
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

verde() { printf '\033[1;32m%s\033[0m\n' "$*"; }
rojo()  { printf '\033[1;31m%s\033[0m\n' "$*" >&2; }

DOCKER="docker"
if ! docker info >/dev/null 2>&1; then
  if sudo -n docker info >/dev/null 2>&1; then DOCKER="sudo docker"; fi
fi

generar_env() {
  [[ -f .env ]] && return
  verde "Creando .env con secretos aleatorios..."
  local admin_pass
  admin_pass="$(openssl rand -base64 18 | tr -dc 'A-Za-z0-9' | head -c 14)"
  cat > .env <<ENV
PGDATABASE=pnk_security
PGUSER=pnk
PGPASSWORD=$(openssl rand -hex 24)
JWT_SECRET=$(openssl rand -base64 48 | tr -d '\n')
ADMIN_EMAIL=admin@pnk.cl
ADMIN_PASSWORD=${admin_pass}
COOKIE_SECURE=false
TRUST_PROXY_HOPS=1
HTTP_PORT=80
ENV
  chmod 600 .env
  verde "Administrador: admin@pnk.cl / ${admin_pass}   (guardado en .env)"
}

local_up() {
  command -v docker >/dev/null || { rojo "Instale Docker Desktop / Docker Engine primero."; exit 1; }
  command -v openssl >/dev/null || { rojo "Falta openssl."; exit 1; }
  generar_env
  $DOCKER compose up -d --build
  local puerto; puerto=$(grep '^HTTP_PORT=' .env | cut -d= -f2); puerto=${puerto:-80}
  echo -n "Esperando a que la API responda"
  for _ in $(seq 1 60); do
    if curl -fs "http://localhost:${puerto}/api/health" >/dev/null 2>&1; then
      echo; verde "Listo: http://localhost:${puerto}   Panel admin: http://localhost:${puerto}/admin"
      return
    fi
    echo -n "."; sleep 2
  done
  echo; rojo "La API no respondió. Revise: ./deploy.sh logs"; exit 1
}

case "${1:-}" in
  local)    local_up ;;
  bajar)    $DOCKER compose down ;;
  logs)     $DOCKER compose logs -f --tail=100 ;;
  aws)      bash infra/aws/aws.sh crear ;;
  estado)   bash infra/aws/aws.sh estado ;;
  destruir) bash infra/aws/aws.sh destruir ;;
  jenkins)  bash infra/jenkins/crear-jenkins.sh crear ;;
  desplegar) shift; bash scripts/desplegar.sh "$@" ;;
  *) sed -n '3,15p' "$0"; exit 1 ;;
esac
