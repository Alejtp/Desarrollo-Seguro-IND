#!/usr/bin/env bash
# =====================================================================
#  Crea el servidor Jenkins en una EC2 (AWS Academy).
#  Identidad de Jenkins en AWS: el rol de la instancia (LabInstanceProfile ->
#  LabRole). No se guardan claves de acceso en Jenkins ni en Git: el AWS CLI
#  obtiene credenciales temporales desde el servicio de metadatos (IMDSv2).
#
#  Uso:  infra/jenkins/crear-jenkins.sh crear     # pide su IP pública
#        infra/jenkins/crear-jenkins.sh clave     # muestra la clave inicial
#        infra/jenkins/crear-jenkins.sh destruir
# =====================================================================
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
[[ -f "$DIR/../aws/config.env" ]] && source "$DIR/../aws/config.env"
REGION="${REGION:-us-east-1}"; export AWS_DEFAULT_REGION="$REGION" AWS_PAGER=""
REPO_URL="${REPO_URL:?Defina REPO_URL en infra/aws/config.env}"
BRANCH="${BRANCH:-alejandro}"
PERFIL="${INSTANCE_PROFILE:-LabInstanceProfile}"
NOMBRE="pnk-jenkins"

id_instancia() {
  aws ec2 describe-instances --filters "Name=tag:Name,Values=$NOMBRE" "Name=instance-state-name,Values=pending,running,stopped" \
    --query 'Reservations[0].Instances[0].InstanceId' --output text
}

crear() {
  MI_IP="${MI_IP:?Indique la IP pública de SU computador: MI_IP=1.2.3.4 $0 crear (véala en https://checkip.amazonaws.com)}"
  echo "Jenkins solo aceptará conexiones desde $MI_IP/32 (puerto 8080)"
  VPC=$(aws ec2 describe-vpcs --filters Name=isDefault,Values=true --query 'Vpcs[0].VpcId' --output text)
  SG=$(aws ec2 describe-security-groups --filters Name=group-name,Values=$NOMBRE-sg Name=vpc-id,Values=$VPC --query 'SecurityGroups[0].GroupId' --output text)
  [[ "$SG" == "None" ]] && SG=$(aws ec2 create-security-group --group-name $NOMBRE-sg --description "Jenkins: 8080 solo desde la IP del equipo" --vpc-id "$VPC" --query GroupId --output text)
  aws ec2 authorize-security-group-ingress --group-id "$SG" --protocol tcp --port 8080 --cidr "$MI_IP/32" >/dev/null 2>&1 || true
  if [[ "$(id_instancia)" != "None" ]]; then echo "Ya existe: $(id_instancia)"; return; fi
  AMI=$(aws ssm get-parameter --name /aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64 --query Parameter.Value --output text)
  UD=$(sed -e "s|__REPO_URL__|$REPO_URL|" -e "s|__BRANCH__|$BRANCH|" "$DIR/user-data-jenkins.sh")
  ID=$(aws ec2 run-instances --image-id "$AMI" --instance-type t3.medium \
    --iam-instance-profile Name="$PERFIL" --security-group-ids "$SG" \
    --metadata-options HttpTokens=required,HttpPutResponseHopLimit=2,HttpEndpoint=enabled \
    --block-device-mappings '[{"DeviceName":"/dev/xvda","Ebs":{"VolumeSize":30,"VolumeType":"gp3","Encrypted":true}}]' \
    --tag-specifications "ResourceType=instance,Tags=[{Key=Name,Value=$NOMBRE},{Key=Proyecto,Value=pnk}]" \
    --user-data "$UD" --query 'Instances[0].InstanceId' --output text)
  aws ec2 wait instance-running --instance-ids "$ID"
  IP=$(aws ec2 describe-instances --instance-ids "$ID" --query 'Reservations[0].Instances[0].PublicIpAddress' --output text)
  echo "Jenkins: http://$IP:8080  (listo en ~8 min). Clave inicial: $0 clave"
}

clave() {
  ID=$(id_instancia)
  CMD=$(aws ssm send-command --instance-ids "$ID" --document-name AWS-RunShellScript \
    --parameters 'commands=["docker exec jenkins cat /var/jenkins_home/secrets/initialAdminPassword"]' \
    --query Command.CommandId --output text)
  sleep 5
  aws ssm get-command-invocation --command-id "$CMD" --instance-id "$ID" --query StandardOutputContent --output text
}

destruir() {
  ID=$(id_instancia); [[ "$ID" != "None" ]] && aws ec2 terminate-instances --instance-ids "$ID" >/dev/null && aws ec2 wait instance-terminated --instance-ids "$ID"
  aws ec2 delete-security-group --group-name $NOMBRE-sg 2>/dev/null || true
  echo "Jenkins eliminado"
}

case "${1:-}" in crear) crear ;; clave) clave ;; destruir) destruir ;; *) echo "Uso: $0 {crear|clave|destruir}"; exit 1 ;; esac
