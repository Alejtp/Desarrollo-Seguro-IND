#!/bin/bash
# =====================================================================
#  User-data de las instancias EC2 del Auto Scaling Group.
#  aws.sh reemplaza los marcadores __VARIABLE__ antes de crear la
#  plantilla de lanzamiento. Se ejecuta como root en el primer arranque.
#  Log: /var/log/pnk-user-data.log
# =====================================================================
exec > >(tee -a /var/log/pnk-user-data.log) 2>&1
set -euo pipefail

REGION="__REGION__"
REPO_URL="__REPO_URL__"
BRANCH="__BRANCH__"
PARAM_PREFIX="__PARAM_PREFIX__"
APP_DIR=/opt/pnk

echo "[pnk] === inicio $(date) ==="

# 1) Docker + plugins compose/buildx + git
dnf install -y docker git
systemctl enable --now docker
mkdir -p /usr/libexec/docker/cli-plugins
curl -fsSL "https://github.com/docker/compose/releases/latest/download/docker-compose-linux-x86_64" \
  -o /usr/libexec/docker/cli-plugins/docker-compose
curl -fsSL "https://github.com/docker/buildx/releases/download/v0.17.1/buildx-v0.17.1.linux-amd64" \
  -o /usr/libexec/docker/cli-plugins/docker-buildx
chmod +x /usr/libexec/docker/cli-plugins/docker-compose /usr/libexec/docker/cli-plugins/docker-buildx

# 2) Código de la aplicación en la versión registrada por el despliegue
#    (/pnk/app/APP_VERSION = SHA del commit; si no existe se usa la rama).
VERSION_PEDIDA=$(aws ssm get-parameter --region "$REGION" --name "$PARAM_PREFIX/APP_VERSION" \
  --query Parameter.Value --output text 2>/dev/null || echo "$BRANCH")
rm -rf "$APP_DIR"
git clone --branch "$BRANCH" "$REPO_URL" "$APP_DIR"
cd "$APP_DIR"
git checkout --detach "$VERSION_PEDIDA"
APP_VERSION=$(git rev-parse HEAD)
echo "[pnk] versión a publicar: $APP_VERSION"

# 3) Secretos desde SSM Parameter Store (SecureString) usando el rol de la instancia
param() {
  aws ssm get-parameter --region "$REGION" --name "$PARAM_PREFIX/$1" --with-decryption \
    --query Parameter.Value --output text
}
TOKEN=$(curl -fsS -X PUT "http://169.254.169.254/latest/api/token" -H "X-aws-ec2-metadata-token-ttl-seconds: 300")
INSTANCE_ID=$(curl -fsS -H "X-aws-ec2-metadata-token: $TOKEN" http://169.254.169.254/latest/meta-data/instance-id)

umask 077
cat > .env <<EOF
PGHOST=$(param PGHOST)
PGPORT=5432
PGDATABASE=$(param PGDATABASE)
PGUSER=$(param PGUSER)
PGPASSWORD=$(param PGPASSWORD)
JWT_SECRET=$(param JWT_SECRET)
ADMIN_EMAIL=$(param ADMIN_EMAIL)
ADMIN_PASSWORD=$(param ADMIN_PASSWORD)
COOKIE_SECURE=$(param COOKIE_SECURE)
TRUST_PROXY_HOPS=3
INSTANCE_ID=$INSTANCE_ID
APP_VERSION=$APP_VERSION
EOF

# 4) Construir y levantar los contenedores
docker compose -f docker-compose.aws.yml up -d --build

echo "[pnk] === listo $(date) ==="
