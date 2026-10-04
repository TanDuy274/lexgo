#!/usr/bin/env bash
# Chạy service-roles.sql cho DB đang có (volume mới thì Postgres tự chạy file .sql lúc khởi tạo):
#   docker compose exec postgres bash /opt/lexgo/service-roles.sh
# Mật khẩu: biến môi trường *_SVC_DB_PASSWORD của container postgres (docker-compose.yml).
set -eo pipefail
: "${USER_SVC_DB_PASSWORD:?}" "${CONTENT_SVC_DB_PASSWORD:?}" "${PRACTICE_SVC_DB_PASSWORD:?}" \
  "${ANALYTICS_SVC_DB_PASSWORD:?}" "${AI_SVC_DB_PASSWORD:?}"
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -f /opt/lexgo/service-roles.sql
