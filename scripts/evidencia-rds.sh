#!/usr/bin/env bash
# Muestra la evidencia de protección y disponibilidad de la RDS:
# Multi-AZ, acceso público, zonas y la regla de ingreso al puerto 5432.
set -euo pipefail
export AWS_DEFAULT_REGION="${REGION:-us-east-1}" AWS_PAGER=""
DB_ID="${DB_ID:-pnk-db}"
echo "== Instancia RDS =="
aws rds describe-db-instances --db-instance-identifier "$DB_ID" --query 'DBInstances[0].{
  Motor:Engine, Version:EngineVersion, Clase:DBInstanceClass, Estado:DBInstanceStatus,
  MultiAZ:MultiAZ, ZonaPrincipal:AvailabilityZone, ZonaSecundaria:SecondaryAvailabilityZone,
  AccesoPublico:PubliclyAccessible, Cifrado:StorageEncrypted, Endpoint:Endpoint.Address}' --output table
SG=$(aws rds describe-db-instances --db-instance-identifier "$DB_ID" --query 'DBInstances[0].VpcSecurityGroups[0].VpcSecurityGroupId' --output text)
echo "== Reglas de ingreso del Security Group de la RDS ($SG) =="
aws ec2 describe-security-groups --group-ids "$SG" --query 'SecurityGroups[0].IpPermissions[].{
  Puerto:FromPort, Protocolo:IpProtocol, Origen_SG:UserIdGroupPairs[0].GroupId, Origen_CIDR:IpRanges[0].CidrIp}' --output table
APP=$(aws ec2 describe-security-groups --filters Name=group-name,Values=pnk-app-sg --query 'SecurityGroups[0].GroupId' --output text)
echo "Security Group de la aplicación: $APP  (debe coincidir con Origen_SG y no debe haber Origen_CIDR)"
