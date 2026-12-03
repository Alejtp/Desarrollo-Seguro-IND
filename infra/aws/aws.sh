#!/usr/bin/env bash
# =====================================================================
#  pnkSecurity - Infraestructura en AWS con AWS CLI
#
#  Crea:  Security Groups -> RDS PostgreSQL -> Parámetros SSM ->
#         Launch Template -> Target Group -> Application Load Balancer ->
#         Auto Scaling Group + política de escalado por CPU
#
#  Uso:   ./infra/aws/aws.sh crear      # levanta todo
#         ./infra/aws/aws.sh estado     # muestra recursos, URL y salud
#         ./infra/aws/aws.sh destruir   # elimina todo lo creado
#
#  Pensado para AWS Academy Learner Lab (us-east-1, LabInstanceProfile)
#  y para ejecutarse desde AWS CloudShell o una terminal con AWS CLI v2.
#  Los IDs creados se guardan en infra/aws/.estado (ignorado por git).
# =====================================================================
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ESTADO="$DIR/.estado"
CONFIG="$DIR/config.env"

# ----------------------------------------------------------- configuración
[[ -f "$CONFIG" ]] && source "$CONFIG"
PROYECTO="${PROYECTO:-pnk}"
REGION="${REGION:-${AWS_REGION:-us-east-1}}"
REPO_URL="${REPO_URL:-}"
BRANCH="${BRANCH:-alejandro}"
INSTANCE_TYPE="${INSTANCE_TYPE:-t3.small}"
INSTANCE_PROFILE="${INSTANCE_PROFILE:-LabInstanceProfile}"
ASG_MIN="${ASG_MIN:-2}"
ASG_MAX="${ASG_MAX:-4}"
ASG_DESEADO="${ASG_DESEADO:-2}"
CPU_OBJETIVO="${CPU_OBJETIVO:-50}"
DB_CLASS="${DB_CLASS:-db.t3.micro}"
MULTI_AZ="${MULTI_AZ:-true}"                  # RDS con réplica en espera en otra AZ
DB_NAME="${DB_NAME:-pnk_security}"
DB_USER="${DB_USER:-pnkadmin}"
ADMIN_EMAIL="${ADMIN_EMAIL:-admin@pnk.cl}"
SOLO_CLOUDFLARE="${SOLO_CLOUDFLARE:-false}"   # true = el ALB solo acepta tráfico desde IPs de Cloudflare
CERT_DIR="${CERT_DIR:-$DIR/certs}"            # cert.pem + key.pem (Cloudflare Origin Certificate)
PARAM_PREFIX="/$PROYECTO/app"

export AWS_DEFAULT_REGION="$REGION"
export AWS_PAGER=""

# ------------------------------------------------------------- utilidades
azul()  { printf '\033[1;34m%s\033[0m\n' "$*"; }
verde() { printf '\033[1;32m%s\033[0m\n' "$*"; }
rojo()  { printf '\033[1;31m%s\033[0m\n' "$*" >&2; }
paso()  { echo; azul "==> $*"; }

guardar() { # guardar CLAVE VALOR en .estado
  touch "$ESTADO"; chmod 600 "$ESTADO"
  grep -v "^$1=" "$ESTADO" > "$ESTADO.tmp" || true
  echo "$1=$2" >> "$ESTADO.tmp"; mv "$ESTADO.tmp" "$ESTADO"
}
leer() { [[ -f "$ESTADO" ]] && grep "^$1=" "$ESTADO" | tail -1 | cut -d= -f2- || true; }

aleatorio() { openssl rand -base64 "$1" | tr -dc 'A-Za-z0-9' | head -c "$2"; }

verificar_requisitos() {
  command -v aws >/dev/null || { rojo "Falta AWS CLI v2 (use AWS CloudShell o instálelo)."; exit 1; }
  command -v openssl >/dev/null || { rojo "Falta openssl."; exit 1; }
  aws sts get-caller-identity --query Arn --output text >/dev/null \
    || { rojo "Credenciales AWS no válidas. En AWS Academy copie 'AWS Details > AWS CLI' a ~/.aws/credentials"; exit 1; }
  [[ -n "$REPO_URL" ]] || { rojo "Defina REPO_URL (repositorio git PÚBLICO) en infra/aws/config.env"; exit 1; }
}

# ============================================================== CREAR
crear() {
  verificar_requisitos
  verde "Cuenta: $(aws sts get-caller-identity --query Arn --output text)  Región: $REGION"

  # ---------------------------------------------------------------- red
  paso "1/9 Red: VPC por defecto y subredes"
  VPC_ID=$(aws ec2 describe-vpcs --filters Name=isDefault,Values=true --query 'Vpcs[0].VpcId' --output text)
  [[ "$VPC_ID" != "None" ]] || { rojo "No existe VPC por defecto en $REGION"; exit 1; }
  # Una subred por zona de disponibilidad (el ALB exige al menos 2 AZ)
  SUBNETS=$(aws ec2 describe-subnets --filters Name=vpc-id,Values="$VPC_ID" Name=default-for-az,Values=true \
    --query 'Subnets[?AvailabilityZone!=`us-east-1e`].SubnetId' --output text | tr '\t' ' ')
  SUBNETS_CSV=$(echo "$SUBNETS" | tr ' ' ',')
  guardar VPC_ID "$VPC_ID"; guardar SUBNETS "$SUBNETS"
  echo "VPC $VPC_ID  subredes: $SUBNETS"

  # ---------------------------------------------------- security groups
  paso "2/9 Security Groups (ALB -> App -> RDS)"
  crear_sg() { # nombre descripción
    local id
    id=$(aws ec2 describe-security-groups --filters Name=group-name,Values="$1" Name=vpc-id,Values="$VPC_ID" \
      --query 'SecurityGroups[0].GroupId' --output text)
    if [[ "$id" == "None" ]]; then
      id=$(aws ec2 create-security-group --group-name "$1" --description "$2" --vpc-id "$VPC_ID" --query GroupId --output text)
      aws ec2 create-tags --resources "$id" --tags Key=Name,Value="$1" Key=Proyecto,Value="$PROYECTO"
    fi
    echo "$id"
  }
  permitir() { aws ec2 authorize-security-group-ingress "$@" >/dev/null 2>&1 || true; }

  SG_ALB=$(crear_sg "$PROYECTO-alb-sg" "ALB: HTTP/HTTPS publico")
  SG_APP=$(crear_sg "$PROYECTO-app-sg" "EC2: solo trafico desde el ALB")
  SG_RDS=$(crear_sg "$PROYECTO-rds-sg" "RDS: solo PostgreSQL desde las EC2")
  guardar SG_ALB "$SG_ALB"; guardar SG_APP "$SG_APP"; guardar SG_RDS "$SG_RDS"

  if [[ "$SOLO_CLOUDFLARE" == "true" ]]; then
    echo "ALB restringido a los rangos IPv4 de Cloudflare"
    for cidr in $(curl -fsS https://www.cloudflare.com/ips-v4); do
      permitir --group-id "$SG_ALB" --protocol tcp --port 80 --cidr "$cidr"
      permitir --group-id "$SG_ALB" --protocol tcp --port 443 --cidr "$cidr"
    done
  else
    permitir --group-id "$SG_ALB" --protocol tcp --port 80 --cidr 0.0.0.0/0
    permitir --group-id "$SG_ALB" --protocol tcp --port 443 --cidr 0.0.0.0/0
  fi
  permitir --group-id "$SG_APP" --protocol tcp --port 80 --source-group "$SG_ALB"
  permitir --group-id "$SG_RDS" --protocol tcp --port 5432 --source-group "$SG_APP"
  echo "ALB=$SG_ALB  APP=$SG_APP  RDS=$SG_RDS"

  # ---------------------------------------------------------------- RDS
  paso "3/9 Amazon RDS PostgreSQL ($DB_CLASS, Multi-AZ=$MULTI_AZ) - puede tardar 10 a 20 minutos"
  DB_ID="$PROYECTO-db"
  DB_PASS="$(leer DB_PASS)"; [[ -n "$DB_PASS" ]] || { DB_PASS="$(aleatorio 48 32)"; guardar DB_PASS "$DB_PASS"; }
  aws rds create-db-subnet-group --db-subnet-group-name "$PROYECTO-db-subnets" \
    --db-subnet-group-description "Subredes RDS $PROYECTO" --subnet-ids $SUBNETS >/dev/null 2>&1 || true
  if ! aws rds describe-db-instances --db-instance-identifier "$DB_ID" >/dev/null 2>&1; then
    aws rds create-db-instance \
      --db-instance-identifier "$DB_ID" \
      --engine postgres \
      --db-instance-class "$DB_CLASS" \
      --allocated-storage 20 --storage-type gp2 \
      --db-name "$DB_NAME" \
      --master-username "$DB_USER" \
      --master-user-password "$DB_PASS" \
      --vpc-security-group-ids "$SG_RDS" \
      --db-subnet-group-name "$PROYECTO-db-subnets" \
      --no-publicly-accessible \
      --storage-encrypted \
      --backup-retention-period 1 \
      $([[ "$MULTI_AZ" == "true" ]] && echo --multi-az || echo --no-multi-az) \
      --tags Key=Proyecto,Value="$PROYECTO" >/dev/null
  fi
  guardar DB_ID "$DB_ID"
  # Si la RDS ya existía sin Multi-AZ, se convierte (sin pérdida de datos).
  ACTUAL_MAZ=$(aws rds describe-db-instances --db-instance-identifier "$DB_ID" --query 'DBInstances[0].MultiAZ' --output text)
  if [[ "$MULTI_AZ" == "true" && "$ACTUAL_MAZ" == "False" ]]; then
    echo "Convirtiendo $DB_ID a Multi-AZ..."
    aws rds wait db-instance-available --db-instance-identifier "$DB_ID"
    aws rds modify-db-instance --db-instance-identifier "$DB_ID" --multi-az --apply-immediately >/dev/null
    sleep 30
  fi
  echo "Esperando a que RDS esté disponible..."
  aws rds wait db-instance-available --db-instance-identifier "$DB_ID"
  DB_HOST=$(aws rds describe-db-instances --db-instance-identifier "$DB_ID" --query 'DBInstances[0].Endpoint.Address' --output text)
  guardar DB_HOST "$DB_HOST"
  verde "RDS lista: $DB_HOST"

  # ----------------------------------------------------- certificado (opcional)
  CERT_ARN="$(leer CERT_ARN)"
  if [[ -z "$CERT_ARN" && -f "$CERT_DIR/cert.pem" && -f "$CERT_DIR/key.pem" ]]; then
    paso "Importando Cloudflare Origin Certificate en ACM"
    CERT_ARN=$(aws acm import-certificate --certificate "fileb://$CERT_DIR/cert.pem" \
      --private-key "fileb://$CERT_DIR/key.pem" --query CertificateArn --output text)
    guardar CERT_ARN "$CERT_ARN"
  fi
  COOKIE_SECURE=true   # el navegador siempre llega por HTTPS a través de Cloudflare

  # ------------------------------------------------------------ secretos SSM
  paso "4/9 Secretos en SSM Parameter Store (SecureString)"
  JWT_SECRET="$(leer JWT_SECRET)"; [[ -n "$JWT_SECRET" ]] || { JWT_SECRET="$(aleatorio 64 48)"; guardar JWT_SECRET "$JWT_SECRET"; }
  ADMIN_PASSWORD="$(leer ADMIN_PASSWORD)"; [[ -n "$ADMIN_PASSWORD" ]] || { ADMIN_PASSWORD="$(aleatorio 24 16)"; guardar ADMIN_PASSWORD "$ADMIN_PASSWORD"; }
  ssm() { aws ssm put-parameter --name "$PARAM_PREFIX/$1" --value "$2" --type SecureString --overwrite >/dev/null; }
  ssm PGHOST "$DB_HOST"; ssm PGDATABASE "$DB_NAME"; ssm PGUSER "$DB_USER"; ssm PGPASSWORD "$DB_PASS"
  ssm JWT_SECRET "$JWT_SECRET"; ssm ADMIN_EMAIL "$ADMIN_EMAIL"; ssm ADMIN_PASSWORD "$ADMIN_PASSWORD"
  ssm COOKIE_SECURE "$COOKIE_SECURE"
  # Versión a publicar: solo se crea si no existe (luego la cambia scripts/desplegar.sh)
  aws ssm get-parameter --name "$PARAM_PREFIX/APP_VERSION" >/dev/null 2>&1 \
    || aws ssm put-parameter --name "$PARAM_PREFIX/APP_VERSION" --value "$BRANCH" --type String >/dev/null
  echo "Parámetros guardados en $PARAM_PREFIX/*"

  # ------------------------------------------------------- launch template
  paso "5/9 Launch Template (Amazon Linux 2023 + Docker)"
  AMI=$(aws ssm get-parameter --name /aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64 \
    --query Parameter.Value --output text)
  USER_DATA=$(sed -e "s|__REGION__|$REGION|" -e "s|__REPO_URL__|$REPO_URL|" -e "s|__BRANCH__|$BRANCH|" \
    -e "s|__PARAM_PREFIX__|$PARAM_PREFIX|" "$DIR/user-data.sh" | base64 -w0)
  LT_NAME="$PROYECTO-lt"
  LT_DATA=$(cat <<JSON
{
  "ImageId": "$AMI",
  "InstanceType": "$INSTANCE_TYPE",
  "IamInstanceProfile": { "Name": "$INSTANCE_PROFILE" },
  "NetworkInterfaces": [{ "DeviceIndex": 0, "AssociatePublicIpAddress": true, "Groups": ["$SG_APP"] }],
  "MetadataOptions": { "HttpTokens": "required", "HttpEndpoint": "enabled" },
  "BlockDeviceMappings": [{ "DeviceName": "/dev/xvda", "Ebs": { "VolumeSize": 16, "VolumeType": "gp3", "Encrypted": true } }],
  "UserData": "$USER_DATA",
  "TagSpecifications": [{ "ResourceType": "instance", "Tags": [{ "Key": "Name", "Value": "$PROYECTO-app" }, { "Key": "Proyecto", "Value": "$PROYECTO" }] }]
}
JSON
)
  if aws ec2 describe-launch-templates --launch-template-names "$LT_NAME" >/dev/null 2>&1; then
    aws ec2 create-launch-template-version --launch-template-name "$LT_NAME" --launch-template-data "$LT_DATA" >/dev/null
    VER=$(aws ec2 describe-launch-templates --launch-template-names "$LT_NAME" --query 'LaunchTemplates[0].LatestVersionNumber' --output text)
    aws ec2 modify-launch-template --launch-template-name "$LT_NAME" --default-version "$VER" >/dev/null
  else
    aws ec2 create-launch-template --launch-template-name "$LT_NAME" --launch-template-data "$LT_DATA" >/dev/null
  fi
  guardar LT_NAME "$LT_NAME"
  echo "Plantilla $LT_NAME con AMI $AMI ($INSTANCE_TYPE)"

  # ------------------------------------------------------------ target group
  paso "6/9 Target Group (health check /api/health)"
  TG_ARN=$(aws elbv2 describe-target-groups --names "$PROYECTO-tg" --query 'TargetGroups[0].TargetGroupArn' --output text 2>/dev/null || true)
  if [[ -z "$TG_ARN" || "$TG_ARN" == "None" ]]; then
    TG_ARN=$(aws elbv2 create-target-group --name "$PROYECTO-tg" --protocol HTTP --port 80 --vpc-id "$VPC_ID" \
      --target-type instance --health-check-path /api/health --health-check-interval-seconds 15 \
      --healthy-threshold-count 2 --unhealthy-threshold-count 3 --matcher HttpCode=200 \
      --query 'TargetGroups[0].TargetGroupArn' --output text)
  fi
  aws elbv2 modify-target-group-attributes --target-group-arn "$TG_ARN" \
    --attributes Key=deregistration_delay.timeout_seconds,Value=30 >/dev/null
  guardar TG_ARN "$TG_ARN"

  # ------------------------------------------------------------ load balancer
  paso "7/9 Application Load Balancer"
  ALB_ARN=$(aws elbv2 describe-load-balancers --names "$PROYECTO-alb" --query 'LoadBalancers[0].LoadBalancerArn' --output text 2>/dev/null || true)
  if [[ -z "$ALB_ARN" || "$ALB_ARN" == "None" ]]; then
    ALB_ARN=$(aws elbv2 create-load-balancer --name "$PROYECTO-alb" --type application --scheme internet-facing \
      --subnets $SUBNETS --security-groups "$SG_ALB" --query 'LoadBalancers[0].LoadBalancerArn' --output text)
  fi
  aws elbv2 modify-load-balancer-attributes --load-balancer-arn "$ALB_ARN" \
    --attributes Key=routing.http.drop_invalid_header_fields.enabled,Value=true >/dev/null
  guardar ALB_ARN "$ALB_ARN"
  aws elbv2 wait load-balancer-available --load-balancer-arns "$ALB_ARN"
  ALB_DNS=$(aws elbv2 describe-load-balancers --load-balancer-arns "$ALB_ARN" --query 'LoadBalancers[0].DNSName' --output text)
  guardar ALB_DNS "$ALB_DNS"

  # Listeners: con certificado -> 443 HTTPS y 80 redirige; sin certificado -> 80 HTTP
  EXISTENTES=$(aws elbv2 describe-listeners --load-balancer-arn "$ALB_ARN" --query 'Listeners[].Port' --output text)
  if [[ -n "$CERT_ARN" ]]; then
    [[ "$EXISTENTES" == *443* ]] || aws elbv2 create-listener --load-balancer-arn "$ALB_ARN" --protocol HTTPS --port 443 \
      --certificates CertificateArn="$CERT_ARN" --ssl-policy ELBSecurityPolicy-TLS13-1-2-2021-06 \
      --default-actions Type=forward,TargetGroupArn="$TG_ARN" >/dev/null
    if [[ "$EXISTENTES" == *80* ]]; then
      # El listener 80 creado antes (forward) pasa a redirigir a HTTPS.
      L80=$(aws elbv2 describe-listeners --load-balancer-arn "$ALB_ARN" --query 'Listeners[?Port==`80`].ListenerArn' --output text)
      aws elbv2 modify-listener --listener-arn "$L80" \
        --default-actions 'Type=redirect,RedirectConfig={Protocol=HTTPS,Port=443,StatusCode=HTTP_301}' >/dev/null
    else
      aws elbv2 create-listener --load-balancer-arn "$ALB_ARN" --protocol HTTP --port 80 \
        --default-actions 'Type=redirect,RedirectConfig={Protocol=HTTPS,Port=443,StatusCode=HTTP_301}' >/dev/null
    fi
    echo "Listeners: 443 (HTTPS, certificado de origen de Cloudflare) y 80 -> 443"
  else
    [[ "$EXISTENTES" == *80* ]] || aws elbv2 create-listener --load-balancer-arn "$ALB_ARN" --protocol HTTP --port 80 \
      --default-actions Type=forward,TargetGroupArn="$TG_ARN" >/dev/null
    echo "Listener: 80 (HTTP). Cloudflare en modo SSL 'Flexible' (ver manual) o agregue certs/ y vuelva a ejecutar."
  fi

  # ---------------------------------------------------------- auto scaling
  paso "8/9 Auto Scaling Group (min $ASG_MIN / deseado $ASG_DESEADO / max $ASG_MAX)"
  ASG_NAME="$PROYECTO-asg"
  if aws autoscaling describe-auto-scaling-groups --auto-scaling-group-names "$ASG_NAME" \
       --query 'AutoScalingGroups[0].AutoScalingGroupName' --output text | grep -q "$ASG_NAME"; then
    aws autoscaling update-auto-scaling-group --auto-scaling-group-name "$ASG_NAME" \
      --launch-template LaunchTemplateName="$LT_NAME",Version='$Default' \
      --min-size "$ASG_MIN" --max-size "$ASG_MAX" --desired-capacity "$ASG_DESEADO"
    aws autoscaling start-instance-refresh --auto-scaling-group-name "$ASG_NAME" \
      --preferences MinHealthyPercentage=100,MaxHealthyPercentage=200,InstanceWarmup=300 >/dev/null || true
    echo "ASG actualizado (instance refresh iniciado para aplicar la nueva versión)"
  else
    aws autoscaling create-auto-scaling-group --auto-scaling-group-name "$ASG_NAME" \
      --launch-template LaunchTemplateName="$LT_NAME",Version='$Default' \
      --min-size "$ASG_MIN" --max-size "$ASG_MAX" --desired-capacity "$ASG_DESEADO" \
      --vpc-zone-identifier "$SUBNETS_CSV" \
      --target-group-arns "$TG_ARN" \
      --health-check-type ELB --health-check-grace-period 420 \
      --tags Key=Proyecto,Value="$PROYECTO",PropagateAtLaunch=true
  fi
  guardar ASG_NAME "$ASG_NAME"

  paso "9/9 Política de escalado: mantener CPU promedio en ${CPU_OBJETIVO}%"
  aws autoscaling put-scaling-policy --auto-scaling-group-name "$ASG_NAME" --policy-name "$PROYECTO-cpu-$CPU_OBJETIVO" \
    --policy-type TargetTrackingScaling --estimated-instance-warmup 300 \
    --target-tracking-configuration "{\"PredefinedMetricSpecification\":{\"PredefinedMetricType\":\"ASGAverageCPUUtilization\"},\"TargetValue\":$CPU_OBJETIVO}" >/dev/null

  echo
  verde "=============================================================="
  verde " Infraestructura creada."
  verde " Load Balancer:  http://$ALB_DNS"
  verde " Admin:          $ADMIN_EMAIL  /  (contraseña en $ESTADO -> ADMIN_PASSWORD)"
  verde "=============================================================="
  echo "Las instancias tardan ~4-6 min en instalar Docker y construir la app."
  echo "Revise con:  $0 estado"
  echo "Siguiente paso MANUAL: en Cloudflare cree un registro CNAME (proxied) hacia:"
  echo "    $ALB_DNS"
}

# ============================================================== ESTADO
estado() {
  [[ -f "$ESTADO" ]] || { rojo "No hay estado: aún no se ejecuta 'crear'"; exit 1; }
  ALB_DNS=$(leer ALB_DNS); TG_ARN=$(leer TG_ARN); ASG_NAME=$(leer ASG_NAME); DB_ID=$(leer DB_ID)
  paso "RDS"
  aws rds describe-db-instances --db-instance-identifier "$DB_ID" \
    --query 'DBInstances[0].[DBInstanceStatus,Endpoint.Address,DBInstanceClass]' --output table 2>/dev/null || echo "(no existe)"
  paso "Auto Scaling Group"
  aws autoscaling describe-auto-scaling-groups --auto-scaling-group-names "$ASG_NAME" \
    --query 'AutoScalingGroups[0].{Min:MinSize,Deseado:DesiredCapacity,Max:MaxSize,Instancias:length(Instances)}' --output table 2>/dev/null || true
  aws autoscaling describe-auto-scaling-groups --auto-scaling-group-names "$ASG_NAME" \
    --query 'AutoScalingGroups[0].Instances[].[InstanceId,AvailabilityZone,LifecycleState,HealthStatus]' --output table 2>/dev/null || true
  paso "Salud en el Target Group"
  aws elbv2 describe-target-health --target-group-arn "$TG_ARN" \
    --query 'TargetHealthDescriptions[].[Target.Id,TargetHealth.State,TargetHealth.Reason]' --output table 2>/dev/null || true
  paso "Prueba del balanceo (5 peticiones a /api/health)"
  PROTO=http; [[ -n "$(leer CERT_ARN)" ]] && PROTO=https
  # -k: el certificado de origen de Cloudflare no es válido para el nombre del ALB
  for _ in 1 2 3 4 5; do curl -sk -m 5 "$PROTO://$ALB_DNS/api/health" || echo "(sin respuesta aún)"; echo; done
  echo; verde "URL del ALB: http://$ALB_DNS"
}

# ============================================================== DESTRUIR
destruir() {
  [[ -f "$ESTADO" ]] || { rojo "No hay estado que destruir"; exit 1; }
  read -r -p "Esto ELIMINA el ASG, ALB, RDS (sin snapshot) y los SG. Escriba 'si' para continuar: " ok
  [[ "$ok" == "si" ]] || exit 0
  ASG_NAME=$(leer ASG_NAME); ALB_ARN=$(leer ALB_ARN); TG_ARN=$(leer TG_ARN); LT_NAME=$(leer LT_NAME)
  DB_ID=$(leer DB_ID); CERT_ARN=$(leer CERT_ARN)

  paso "Eliminando Auto Scaling Group"
  aws autoscaling delete-auto-scaling-group --auto-scaling-group-name "$ASG_NAME" --force-delete 2>/dev/null || true
  while aws autoscaling describe-auto-scaling-groups --auto-scaling-group-names "$ASG_NAME" \
        --query 'AutoScalingGroups[0].AutoScalingGroupName' --output text 2>/dev/null | grep -q "$ASG_NAME"; do
    echo "  esperando..."; sleep 15
  done
  paso "Eliminando Load Balancer, Target Group y Launch Template"
  [[ -n "$ALB_ARN" ]] && aws elbv2 delete-load-balancer --load-balancer-arn "$ALB_ARN" 2>/dev/null || true
  [[ -n "$ALB_ARN" ]] && aws elbv2 wait load-balancers-deleted --load-balancer-arns "$ALB_ARN" 2>/dev/null || true
  sleep 10
  [[ -n "$TG_ARN" ]] && aws elbv2 delete-target-group --target-group-arn "$TG_ARN" 2>/dev/null || true
  [[ -n "$LT_NAME" ]] && aws ec2 delete-launch-template --launch-template-name "$LT_NAME" >/dev/null 2>&1 || true
  [[ -n "$CERT_ARN" ]] && aws acm delete-certificate --certificate-arn "$CERT_ARN" 2>/dev/null || true
  paso "Eliminando RDS (5-10 min)"
  aws rds delete-db-instance --db-instance-identifier "$DB_ID" --skip-final-snapshot --delete-automated-backups >/dev/null 2>&1 || true
  aws rds wait db-instance-deleted --db-instance-identifier "$DB_ID" 2>/dev/null || true
  aws rds delete-db-subnet-group --db-subnet-group-name "$PROYECTO-db-subnets" 2>/dev/null || true
  paso "Eliminando parámetros SSM y Security Groups"
  for p in PGHOST PGDATABASE PGUSER PGPASSWORD JWT_SECRET ADMIN_EMAIL ADMIN_PASSWORD COOKIE_SECURE APP_VERSION; do
    aws ssm delete-parameter --name "$PARAM_PREFIX/$p" 2>/dev/null || true
  done
  sleep 20   # las interfaces de red del ALB tardan en liberarse
  for sg in "$(leer SG_RDS)" "$(leer SG_APP)" "$(leer SG_ALB)"; do
    [[ -n "$sg" ]] && aws ec2 delete-security-group --group-id "$sg" 2>/dev/null || echo "  (reintente luego: $sg)"
  done
  mv "$ESTADO" "$ESTADO.borrado.$(date +%s)"
  verde "Recursos eliminados."
}

case "${1:-}" in
  crear) crear ;;
  estado) estado ;;
  destruir) destruir ;;
  *) echo "Uso: $0 {crear|estado|destruir}"; exit 1 ;;
esac
