#!/usr/bin/env bash
# Deploy bản production lên máy Ubuntu. GitHub Actions (self-hosted runner) gọi script này sau mỗi lần CI trên
# main đạt; chạy tay được: SRC_DIR=<thư mục code mới> bash scripts/deploy/deploy.sh
#
# 1. Đồng bộ code từ SRC_DIR (bản checkout của runner) sang DEPLOY_DIR (mặc định ~/toeic-ai-platform).
#    Giữ nguyên những thứ chỉ có trên server: .env, data/, backups/, docker-compose.override.yml.
#    Luôn deploy từ cùng 1 thư mục để Compose giữ đúng tên project → volume Postgres / MinIO không đổi.
# 2. Build image (Dockerfile.prod), bật Postgres, chạy migration TypeORM bằng image mới.
# 3. docker compose up -d --wait, kiểm tra Traefik trả lời ở cổng 8081, dọn image cũ.
#
# Biến môi trường: DEPLOY_DIR, RUN_MIGRATIONS=0 (bỏ bước migration), HEALTH_URL.
set -euo pipefail

SRC_DIR="${SRC_DIR:-$(pwd)}"
DEPLOY_DIR="${DEPLOY_DIR:-$HOME/toeic-ai-platform}"
RUN_MIGRATIONS="${RUN_MIGRATIONS:-1}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:8081/}"
MIGRATE_SERVICES=(user-svc content-svc practice-svc)

log() { printf '\n==> %s\n' "$*"; }
die() { printf 'LỖI: %s\n' "$*" >&2; exit 1; }

command -v docker >/dev/null || die "chưa cài Docker"
command -v rsync >/dev/null || die "chưa cài rsync (sudo apt install -y rsync)"
docker compose version >/dev/null || die "chưa có Docker Compose plugin"
[ -f "$SRC_DIR/docker-compose.yml" ] || die "SRC_DIR=$SRC_DIR không phải thư mục repo"
[ -f "$DEPLOY_DIR/.env" ] || die "thiếu $DEPLOY_DIR/.env (tạo từ env.example, xem docs/deploy_ubuntu.md)"

COMMIT="$(git -C "$SRC_DIR" rev-parse --short HEAD 2>/dev/null || echo unknown)"

if [ "$(realpath "$SRC_DIR")" != "$(realpath "$DEPLOY_DIR")" ]; then
  log "Đồng bộ code $COMMIT → $DEPLOY_DIR"
  mkdir -p "$DEPLOY_DIR"
  rsync -a --delete \
    --exclude '.git/' \
    --exclude '.env' --exclude '.env.*' \
    --exclude 'data/' --exclude 'backups/' \
    --exclude 'docker-compose.override.yml' \
    --exclude 'node_modules/' --exclude '.next/' --exclude 'dist/' \
    --exclude '__pycache__/' --exclude '.venv/' \
    --exclude '.deployed' \
    "$SRC_DIR/" "$DEPLOY_DIR/"
fi

cd "$DEPLOY_DIR"
mkdir -p data
dc() { docker compose -f docker-compose.yml -f docker-compose.prod.yml "$@"; }

# Build lần lượt từng service (mặc định Compose build song song cả 9 image → máy ít RAM dễ bị treo / OOM).
# BUILD_PARALLEL=1 để build song song như cũ.
log "Build image"
if [ "${BUILD_PARALLEL:-0}" = "1" ]; then
  dc build --pull
else
  for svc in $(dc config --services); do
    echo "--- build $svc"
    dc build --pull "$svc"
  done
fi

if [ "$RUN_MIGRATIONS" = "1" ]; then
  log "Bật Postgres và chạy migration"
  dc up -d --wait postgres
  for svc in "${MIGRATE_SERVICES[@]}"; do
    echo "--- $svc"
    dc run --rm --no-deps -T "$svc" npm run migration:run
  done
fi

log "Khởi động toàn bộ stack"
dc up -d --remove-orphans --wait --wait-timeout 300

log "Kiểm tra $HEALTH_URL"
ok=0
for _ in $(seq 1 30); do
  if curl -fsS -o /dev/null "$HEALTH_URL"; then ok=1; break; fi
  sleep 5
done
if [ "$ok" != 1 ]; then
  dc ps
  dc logs --tail 80 api-gateway web-client || true
  die "web không trả lời ở $HEALTH_URL"
fi

echo "$COMMIT $(date -Iseconds)" > .deployed
docker image prune -f >/dev/null
dc ps
log "Deploy xong commit $COMMIT"
