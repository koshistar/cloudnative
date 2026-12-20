#!/usr/bin/env bash
# 将已构建或已拉取的镜像导入 minikube 节点。
# 用法：bash scripts/k8s-load-images.sh
set -euo pipefail

IMAGES=(
  "mongodb/mongodb-community-server:7.0-ubi8" # 占位，见下方实际逻辑
)

load() {
  local img="$1"
  echo "==> loading $img"
  minikube image load "$img" --daemon=false || minikube image load "$img"
}

for img in \
  "mongo:7.0" \
  "rabbitmq:4.0-management" \
  "redis:7.4-alpine" \
  "lab/node:latest" \
  "lab/web:latest"; do
  load "$img"
done

echo "==> 集群内镜像："
minikube image ls | grep -E "mongo|rabbitmq|redis|lab/" || true
