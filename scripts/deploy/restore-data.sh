#!/usr/bin/env bash
# Khôi phục dữ liệu MỘT LẦN trên máy Ubuntu từ bản dump Postgres + bản nén volume MinIO.
# GHI ĐÈ toàn bộ DB toeic_db và bucket MinIO đang có. Chạy trong thư mục deploy (có .env):
#
#   cd ~/toeic-ai-platform
#   bash scripts/deploy/restore-data.sh ~/dump.sql ~/minio.tgz
#
# - Dump: nhận cả dạng SQL thường (pg_dump) lẫn dạng custom (pg_dump -Fc). Bỏ owner / quyền cũ trong dump,
#   sau đó chạy service-roles.sh để giao lại bảng cho user của từng service (không thì permission denied).
# - minio.tgz: bản tar của thư mục /data trong container MinIO (có .minio.sys/ và các bucket); tự nhận ra
#   các tầng thư mục bọc ngoài.
# - Nếu .env có PUBLIC_BASE_URL thì đổi URL media http://localhost:9000 → PUBLIC_BASE_URL
#   (scripts/deploy/rewrite-media-urls.sql). Đổi gốc cũ: OLD_MEDIA_URL=...
# Thêm --yes để bỏ câu hỏi xác nhận.
set -euo pipefail

DUMP="${1:-$HOME/dump.sql}"
MINIO_TGZ="${2:-$HOME/minio.tgz}"
ASSUME_YES=0
for a in "$@"; do [ "$a" = "--yes" ] && ASSUME_YES=1; done
OLD_MEDIA_URL="${OLD_MEDIA_URL:-http://localhost:9000}"

log() { printf '\n==> %s\n' "$*"; }
die() { printf 'LỖI: %s\n' "$*" >&2; exit 1; }

[ -f docker-compose.prod.yml ] && [ -f .env ] || die "chạy trong thư mục deploy (có docker-compose.prod.yml và .env)"
[ -f "$DUMP" ] || die "không thấy dump: $DUMP"
[ -f "$MINIO_TGZ" ] || die "không thấy bản nén MinIO: $MINIO_TGZ"

dc() { docker compose -f docker-compose.yml -f docker-compose.prod.yml "$@"; }
env_get() { grep -E "^$1=" .env | tail -n1 | cut -d= -f2- | sed -e 's/^["'\'']//' -e 's/["'\'']$//' || true; }

PG_USER="$(env_get POSTGRES_USER)"; PG_USER="${PG_USER:-toeic}"
PG_DB="$(env_get POSTGRES_DB)"; PG_DB="${PG_DB:-toeic_db}"
PUBLIC_BASE_URL="$(env_get PUBLIC_BASE_URL)"

if [ "$ASSUME_YES" != 1 ]; then
  echo "Sẽ XÓA và ghi đè DB '$PG_DB' bằng $DUMP, và toàn bộ dữ liệu MinIO bằng $MINIO_TGZ."
  read -r -p "Gõ 'yes' để tiếp tục: " ans
  [ "$ans" = "yes" ] || die "đã hủy"
fi

# Sao lưu DB hiện tại trước khi ghi đè (nếu Postgres đang có dữ liệu)
mkdir -p backups
if dc ps --status running postgres 2>/dev/null | grep -q postgres; then
  bk="backups/truoc_restore_$(date +%Y%m%d_%H%M).dump"
  log "Sao lưu DB hiện tại → $bk"
  dc exec -T postgres pg_dump -U "$PG_USER" -d "$PG_DB" -Fc > "$bk" || echo "(bỏ qua: không dump được DB cũ)"
fi

log "Dừng các service ứng dụng (giữ hạ tầng)"
APP_SERVICES=(api-gateway web-client web-admin user-svc content-svc practice-svc analytics-svc ai-svc ai-consumer)
dc stop "${APP_SERVICES[@]}" 2>/dev/null || true

# ---------------- MinIO ----------------
log "Khôi phục MinIO từ $MINIO_TGZ"
dc stop minio 2>/dev/null || true
dc create minio
MINIO_VOL="$(docker inspect toeic_minio --format '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Name}}{{end}}{{end}}')"
[ -n "$MINIO_VOL" ] || die "không tìm được volume /data của toeic_minio"
# Số tầng thư mục bọc ngoài .minio.sys/ trong archive (vd. "data/.minio.sys/..." → 1)
first="$(tar tzf "$MINIO_TGZ" | grep -m1 '\.minio\.sys/' || true)"
[ -n "$first" ] || die "$MINIO_TGZ không có .minio.sys/ — không phải bản tar thư mục data của MinIO"
prefix="${first%%.minio.sys/*}"; prefix="${prefix#./}"
strip=0; [ -n "$prefix" ] && strip="$(printf '%s' "$prefix" | tr -cd '/' | wc -c)"
echo "volume=$MINIO_VOL, strip-components=$strip"
docker run --rm -v "$MINIO_VOL:/data" -v "$(realpath "$MINIO_TGZ"):/backup/minio.tgz:ro" alpine:3 \
  sh -c "find /data -mindepth 1 -delete && tar xzf /backup/minio.tgz -C /data --strip-components=$strip"
dc up -d --wait minio

# ---------------- Postgres ----------------
log "Khôi phục Postgres từ $DUMP"
dc up -d --wait postgres
psql_admin() { dc exec -T postgres psql -v ON_ERROR_STOP=1 -U "$PG_USER" "$@"; }
psql_admin -d postgres -c "DROP DATABASE IF EXISTS \"$PG_DB\" WITH (FORCE);" -c "CREATE DATABASE \"$PG_DB\" OWNER \"$PG_USER\";"

if [ "$(head -c5 "$DUMP")" = "PGDMP" ]; then
  dc exec -T postgres pg_restore -U "$PG_USER" -d "$PG_DB" --no-owner --no-privileges --exit-on-error < "$DUMP"
else
  grep -q '^\\connect ' "$DUMP" && die "dump có \\connect (pg_dumpall) — cần dump 1 DB bằng pg_dump"
  # Bỏ ALTER ... OWNER TO / GRANT / REVOKE ngoài các khối COPY (role cũ có thể chưa tồn tại)
  awk '
    incopy { print; if ($0 == "\\.") incopy = 0; next }
    /^COPY .* FROM stdin;$/ { incopy = 1; print; next }
    /^ALTER .* OWNER TO / || /^GRANT / || /^REVOKE / || /^ALTER DEFAULT PRIVILEGES / { next }
    { print }
  ' "$DUMP" | psql_admin -q -d "$PG_DB" >/dev/null
fi

log "Giao lại bảng cho user từng service (service-roles.sh)"
dc exec -T postgres bash /opt/lexgo/service-roles.sh

if [ -n "$PUBLIC_BASE_URL" ] && [ "$PUBLIC_BASE_URL" != "$OLD_MEDIA_URL" ]; then
  log "Đổi URL media $OLD_MEDIA_URL → $PUBLIC_BASE_URL"
  dc exec -T postgres sh -c "psql -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" -v old='$OLD_MEDIA_URL' -v new='$PUBLIC_BASE_URL'" \
    < scripts/deploy/rewrite-media-urls.sql
fi

log "Bật lại toàn bộ stack"
dc up -d --wait --wait-timeout 300
dc ps
log "Khôi phục xong"
