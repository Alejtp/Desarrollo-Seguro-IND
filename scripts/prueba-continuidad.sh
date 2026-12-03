#!/usr/bin/env bash
# =====================================================================
#  Prueba de continuidad: solicitudes periódicas al dominio de Cloudflare
#  mientras se retira de forma controlada uno de los destinos del balanceador.
#
#  Uso:  scripts/prueba-continuidad.sh <url-base> [segundos_por_fase]
#  Ej.:  scripts/prueba-continuidad.sh https://pnk.ejemplo.cl 60
#
#  Fases:  ANTES (2 destinos sanos) -> DURANTE (1 destino desregistrado del
#          Target Group, el ALB lo saca con connection draining) -> DESPUES (destino restituido).
#  Ruta:   /api/health  — dinámica, Cache-Control: no-store, pasa por Node.js
#          y PostgreSQL; se agrega ?t=<nanosegundos> para evitar cualquier caché.
#  Salida: reports/continuidad-<fecha>.csv  +  resumen (errores y duración
#          de la interrupción más larga).
#  Requiere AWS CLI con permisos sobre el ASG (CloudShell o Jenkins).
# =====================================================================
set -euo pipefail
URL="${1:?uso: $0 <url-base> [segundos_por_fase]}"
FASE="${2:-60}"
ASG="${ASG_NAME:-pnk-asg}"
TG_NAME="${TG_NAME:-pnk-tg}"
export AWS_DEFAULT_REGION="${REGION:-us-east-1}" AWS_PAGER=""
mkdir -p reports
CSV="reports/continuidad-$(date +%Y%m%d-%H%M%S).csv"
echo "fecha_utc,fase,http,instancia,version,ms" > "$CSV"
TG_ARN=$(aws elbv2 describe-target-groups --names "$TG_NAME" --query 'TargetGroups[0].TargetGroupArn' --output text)

estado_destinos() {
  aws elbv2 describe-target-health --target-group-arn "$TG_ARN" \
    --query 'TargetHealthDescriptions[].[Target.Id,TargetHealth.State]' --output text | tr '\t' ' ' | paste -sd ';'
}

FASE_ACTUAL="ANTES"
sondear() {   # sondea en segundo plano cada 1 s hasta que se cree el archivo de parada
  while [[ ! -f /tmp/pnk-parar ]]; do
    local f t0 out code body ms
    f=$(date -u +%Y-%m-%dT%H:%M:%S.%3NZ); t0=$(date +%s%3N)
    out=$(curl -s -m 5 -w '\n%{http_code}' -H 'Cache-Control: no-cache' "$URL/api/health?t=$(date +%s%N)" || echo -e "\n000")
    code=$(echo "$out" | tail -1); body=$(echo "$out" | head -n -1)
    ms=$(( $(date +%s%3N) - t0 ))
    echo "$f,$(cat /tmp/pnk-fase),$code,$(echo "$body" | sed -n 's/.*"instancia":"\([^"]*\)".*/\1/p'),$(echo "$body" | sed -n 's/.*"version":"\([0-9a-f]\{7\}\).*/\1/p'),$ms" >> "$CSV"
    sleep 1
  done
}

rm -f /tmp/pnk-parar; echo ANTES > /tmp/pnk-fase
echo "Destinos: $(estado_destinos)"
sondear & PID=$!
trap 'touch /tmp/pnk-parar; wait $PID 2>/dev/null || true' EXIT

echo "[$(date -u +%T)] Fase ANTES ($FASE s) con ambos destinos sanos"; sleep "$FASE"

# Retiro controlado: se desregistra la instancia del Target Group (el ALB
# deja de enviarle tráfico nuevo tras el connection draining de 30 s).
# Mientras dure la prueba el ASG usa health check EC2 para no reemplazarla
# (se evita EnterStandby, que el laboratorio puede bloquear igual que el
# instance refresh); al final se restituye todo.
INSTANCIA=$(aws elbv2 describe-target-health --target-group-arn "$TG_ARN" \
  --query 'TargetHealthDescriptions[?TargetHealth.State==`healthy`].Target.Id | [0]' --output text)
TIPO_ORIG=$(aws autoscaling describe-auto-scaling-groups --auto-scaling-group-names "$ASG" --query 'AutoScalingGroups[0].HealthCheckType' --output text)
restituir() {
  aws elbv2 register-targets --target-group-arn "$TG_ARN" --targets Id="$INSTANCIA" 2>/dev/null || true
  aws autoscaling update-auto-scaling-group --auto-scaling-group-name "$ASG" --health-check-type "$TIPO_ORIG" 2>/dev/null || true
}
trap 'restituir; touch /tmp/pnk-parar; wait $PID 2>/dev/null || true' EXIT
echo DURANTE > /tmp/pnk-fase
echo "[$(date -u +%T)] Retirando $INSTANCIA del balanceador (deregister-targets)"
aws autoscaling update-auto-scaling-group --auto-scaling-group-name "$ASG" --health-check-type EC2
aws elbv2 deregister-targets --target-group-arn "$TG_ARN" --targets Id="$INSTANCIA"
sleep "$FASE"
echo "Destinos durante el retiro: $(estado_destinos)"

echo "[$(date -u +%T)] Restituyendo $INSTANCIA"
restituir
for _ in $(seq 1 40); do estado_destinos | grep -q "$INSTANCIA healthy" && break; sleep 5; done
echo DESPUES > /tmp/pnk-fase
echo "[$(date -u +%T)] Fase DESPUES ($FASE s). Destinos: $(estado_destinos)"; sleep "$FASE"
trap - EXIT; touch /tmp/pnk-parar; wait $PID 2>/dev/null || true

# ------------------------------------------------------------- resumen
echo; echo "================ RESUMEN ($CSV) ================"
awk -F, 'NR>1 {
  n[$2]++; if ($3!="200") { e[$2]++; if (!ini) ini=$1; fin=$1; seguidos++; if (seguidos>max) max=seguidos } else seguidos=0
  inst[$2" "$4]++
} END {
  for (f in n) printf "%-8s solicitudes=%d errores=%d\n", f, n[f], e[f]+0
  print "Instancias que respondieron por fase:"; for (k in inst) if (k !~ / $/) printf "   %s -> %d\n", k, inst[k]
  if (max>0) printf "Interrupción: %d solicitudes fallidas consecutivas (~%d s), primera %s, última %s\n", max, max, ini, fin
  else print "Interrupción: ninguna (0 errores)"
}' "$CSV"
