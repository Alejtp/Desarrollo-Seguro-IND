#!/bin/bash
# Arranque de la EC2 de Jenkins (Amazon Linux 2023). Log: /var/log/pnk-jenkins.log
exec > >(tee -a /var/log/pnk-jenkins.log) 2>&1
set -euo pipefail
REPO_URL="__REPO_URL__"
BRANCH="__BRANCH__"

dnf install -y docker git
systemctl enable --now docker
mkdir -p /usr/libexec/docker/cli-plugins
curl -fsSL "https://github.com/docker/buildx/releases/download/v0.17.1/buildx-v0.17.1.linux-amd64" \
  -o /usr/libexec/docker/cli-plugins/docker-buildx && chmod +x /usr/libexec/docker/cli-plugins/docker-buildx

git clone --depth 1 --branch "$BRANCH" "$REPO_URL" /opt/pnk-src
docker build -t pnk-jenkins:lts /opt/pnk-src/infra/jenkins

# Red compartida: el pipeline crea ahí el PostgreSQL temporal de pruebas.
docker network create ci || true
docker volume create jenkins_home
docker run -d --name jenkins --restart unless-stopped \
  --network ci -p 8080:8080 \
  -v jenkins_home:/var/jenkins_home \
  -v /var/run/docker.sock:/var/run/docker.sock \
  --group-add "$(stat -c %g /var/run/docker.sock)" \
  -e AWS_DEFAULT_REGION=us-east-1 \
  pnk-jenkins:lts
echo "[pnk] Jenkins iniciado. Clave inicial:"
sleep 60
docker exec jenkins cat /var/jenkins_home/secrets/initialAdminPassword > /root/jenkins-clave-inicial.txt || true
echo "[pnk] listo $(date)"
