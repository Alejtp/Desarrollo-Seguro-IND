#!/usr/bin/env bash
# =====================================================================
#  Despliegue de una versión de pnkSecurity en un ambiente de AWS.
#
#  Uso:     scripts/desplegar.sh <ambiente> <version>
#  Ejemplo: scripts/desplegar.sh pruebas 3f9c2a1d4e5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d
#
#   <ambiente>  nombre de un archivo infra/aws/ambientes/<ambiente>.env
#   <version>   commit de Git (SHA) que se publicará
#
#  Qué hace:
#   1. Comprueba que existan los recursos previos (ASG, Target Group, SSM).
#   2. Registra la versión en SSM (/pnk/app/APP_VERSION).
#   3. Reemplazo progresivo en el Auto Scaling Group: lanza instancias nuevas
#      con esa versión, espera que estén sanas y luego retira las antiguas.
#   4. Verifica por la URL pública que /api/health responde y que
#      /api/version devuelve exactamente la versión desplegada.
#  Códigos de salida: 0 OK · 1 despliegue o verificación fallida ·
#                     2 parámetros o prerrequisitos incorrectos.
#  Volver a la versión anterior: ejecutar el mismo script con el SHA previo
#  (el script lo imprime al comenzar).
# =====================================================================
set -euo pipefail
set +x   # nunca mostrar comandos con valores en el log del pipeline

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
AMBIENTE="${1:-}"; VERSION="${2:-}"
TIMEOUT_REFRESH="${TIMEOUT_REFRESH:-2700}"   # 45 min

err() { echo "ERROR: $1" >&2; exit "${2:-1}"; }
info() { echo "[$(date -u +%H:%M:%S)] $*"; }

[[ -n "$AMBIENTE" && -n "$VERSION" ]] || err "uso: $0 <ambiente> <version>" 2
[[ "$AMBIENTE" =~ ^[a-z0-9-]+$ ]] || err "ambiente no válido" 2
[[ "$VERSION" =~ ^[0-9a-f]{40}$ ]] || err "la versión debe ser un SHA de commit completo (40 hex)" 2
CONF="$DIR/infra/aws/ambientes/$AMBIENTE.env"
[[ -f "$CONF" ]] || err "no existe el ambiente $AMBIENTE ($CONF)" 2
# shellcheck disable=SC1090
source "$CONF"
export AWS_DEFAULT_REGION="$REGION" AWS_PAGER=""

if git -C "$DIR" rev-parse --git-dir >/dev/null 2>&1; then
  git -C "$DIR" cat-file -e "${VERSION}^{commit}" 2>/dev/null || err "el commit $VERSION no existe en el repositorio" 2
fi

# ------------------------------------------------------ 1. prerrequisitos
info "Ambiente: $AMBIENTE · Versión: $VERSION"
info "Identidad AWS: $(aws sts get-caller-identity --query Arn --output text)" || err "sin credenciales AWS" 2
aws autoscaling describe-auto-scaling-groups --auto-scaling-group-names "$ASG_NAME" \
  --query 'AutoScalingGroups[0].AutoScalingGroupName' --output text | grep -q "$ASG_NAME" \
  || err "no existe el Auto Scaling Group $ASG_NAME (ejecute antes infra/aws/aws.sh crear)" 2
TG_ARN=$(aws elbv2 describe-target-groups --names "$TG_NAME" --query 'TargetGroups[0].TargetGroupArn' --output text 2>/dev/null) \
  || err "no existe el Target Group $TG_NAME" 2
aws ssm get-parameter --name "$PARAM_PREFIX/PGHOST" --query Parameter.Name --output text >/dev/null 2>&1 \
  || err "faltan los parámetros SSM en $PARAM_PREFIX" 2

ANTERIOR=$(aws ssm get-parameter --name "$PARAM_PREFIX/APP_VERSION" --query Parameter.Value --output text 2>/dev/null || echo "ninguna")
info "Versión anterior registrada: $ANTERIOR"
info "Para volver atrás: scripts/desplegar.sh $AMBIENTE $ANTERIOR"

# ------------------------------------------------- 2. registrar la versión
aws ssm put-parameter --name "$PARAM_PREFIX/APP_VERSION" --value "$VERSION" --type String --overwrite >/dev/null
info "Versión registrada en SSM ($PARAM_PREFIX/APP_VERSION)"

# ------------------------------------------------ 3. reemplazo progresivo
# AWS Academy bloquea StartInstanceRefresh (SCP), así que el reemplazo se hace
# con las operaciones permitidas: primero se DUPLICA la capacidad (las nuevas
# instancias leen la versión desde SSM al arrancar), se espera a que estén
# sanas en el balanceador y luego se reduce la capacidad con la política
# OldestInstance, que retira las instancias antiguas. Nunca quedan menos
# destinos sanos que al comenzar.
ids_servicio() {
  aws autoscaling describe-auto-scaling-groups --auto-scaling-group-names "$ASG_NAME" \
    --query 'AutoScalingGroups[0].Instances[?LifecycleState==`InService`].InstanceId' --output text | tr '\t' '\n' | sort
}
sanos_tg() {
  aws elbv2 describe-target-health --target-group-arn "$TG_ARN" \
    --query 'TargetHealthDescriptions[?TargetHealth.State==`healthy`].Target.Id' --output text | tr '\t' '\n' | sort
}
read -r MIN MAX DESEADO < <(aws autoscaling describe-auto-scaling-groups --auto-scaling-group-names "$ASG_NAME" \
  --query 'AutoScalingGroups[0].[MinSize,MaxSize,DesiredCapacity]' --output text)
ANTIGUAS=$(ids_servicio)
N=$(echo "$ANTIGUAS" | grep -c . || true); (( N < MIN )) && N=$MIN
DOBLE=$((N * 2)); MAX_TMP=$(( DOBLE > MAX ? DOBLE : MAX ))
info "Instancias actuales ($N): $(echo $ANTIGUAS)"
info "Lanzando $N instancias nuevas con la versión $VERSION (capacidad $N -> $DOBLE)"
# El mínimo también sube temporalmente a $DOBLE: así la política de escalado
# por CPU (que con poca carga quiere reducir) no puede revertir la capacidad
# mientras dura el despliegue.
aws autoscaling update-auto-scaling-group --auto-scaling-group-name "$ASG_NAME" \
  --termination-policies OldestInstance --min-size "$DOBLE" --max-size "$MAX_TMP" --desired-capacity "$DOBLE"
sleep 5
APLICADA=$(aws autoscaling describe-auto-scaling-groups --auto-scaling-group-names "$ASG_NAME" \
  --query 'AutoScalingGroups[0].DesiredCapacity' --output text)
[[ "$APLICADA" == "$DOBLE" ]] || err "AWS no aplicó el cambio de capacidad (deseada=$APLICADA, esperada=$DOBLE)"

INICIO=$(date +%s)
while true; do
  NUEVAS_SANAS=$(comm -23 <(sanos_tg) <(echo "$ANTIGUAS") | grep -c . || true)
  info "Instancias nuevas sanas en el balanceador: $NUEVAS_SANAS de $N"
  (( NUEVAS_SANAS >= N )) && break
  if (( $(date +%s) - INICIO > TIMEOUT_REFRESH )); then
    info "Tiempo agotado: se vuelve a la capacidad original"
    aws autoscaling update-auto-scaling-group --auto-scaling-group-name "$ASG_NAME" --min-size "$MIN" --max-size "$MAX" --desired-capacity "$DESEADO"
    err "las instancias nuevas no quedaron sanas (revise /var/log/pnk-user-data.log)"
  fi
  sleep 30
done

info "Retirando las $N instancias antiguas (capacidad $DOBLE -> $N, política OldestInstance)"
aws autoscaling update-auto-scaling-group --auto-scaling-group-name "$ASG_NAME" --min-size "$MIN" --desired-capacity "$N" --max-size "$MAX"
for _ in $(seq 1 40); do
  QUEDAN=$(comm -12 <(ids_servicio) <(echo "$ANTIGUAS") | grep -c . || true)
  (( QUEDAN == 0 )) && break
  info "Antiguas aún en servicio: $QUEDAN"
  sleep 15
done

# --------------------------------------------------------- 4. verificación
info "Destinos en el Target Group:"
aws elbv2 describe-target-health --target-group-arn "$TG_ARN" \
  --query 'TargetHealthDescriptions[].[Target.Id,TargetHealth.State]' --output text | sed 's/^/    /'

info "Verificando $URL_PUBLICA/api/version (10 respuestas consecutivas)"
OK=0
for intento in $(seq 1 60); do
  RESP=$(curl -fsS -m 10 -H 'Cache-Control: no-cache' "$URL_PUBLICA/api/version?t=$(date +%s%N)" || true)
  PUBLICADA=$(echo "$RESP" | sed -n 's/.*"version":"\([0-9a-f]*\)".*/\1/p')
  if [[ "$PUBLICADA" == "$VERSION" ]]; then
    OK=$((OK + 1))
    [[ $OK -ge 10 ]] && break
  else
    OK=0
    info "  intento $intento: versión publicada '${PUBLICADA:-sin respuesta}'"
    sleep 10
  fi
done
[[ $OK -ge 10 ]] || err "la URL pública no entrega la versión $VERSION"

SALUD=$(curl -fsS -m 10 "$URL_PUBLICA/api/health?t=$(date +%s)" || true)
echo "$SALUD" | grep -q '"estado":"ok"' || err "el health check no responde ok: $SALUD"

info "DESPLIEGUE CORRECTO: $URL_PUBLICA publica la versión $VERSION"
