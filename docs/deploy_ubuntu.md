# Tự động deploy lên máy Ubuntu (CD)

Sau khi cài xong, mỗi lần merge / push vào `main`:

```
push main ──► CI (ci.yml, GitHub-hosted) ──đạt──► Deploy (.github/workflows/deploy.yml, self-hosted runner trên máy Ubuntu)
                                                    └─ scripts/deploy/deploy.sh:
                                                       rsync code → ~/toeic-ai-platform
                                                       build Dockerfile.prod → migration → up -d --wait → curl :8081
```

Vì sao self-hosted runner: máy Ubuntu chỉ có IP Tailscale (`100.x`), runner GitHub-hosted không SSH vào được.
Runner cài trên chính máy Ubuntu, tự kết nối **ra** GitHub để nhận job nên không cần mở port hay IP public.
Code đi theo bản checkout của runner, `.env` và dữ liệu chỉ nằm trên server, không đi qua GitHub.

Những thứ deploy **không** đụng tới trong `~/toeic-ai-platform`: `.env`, `data/`, `backups/`,
`docker-compose.override.yml`, volume Docker (Postgres, MinIO, Redis, RabbitMQ).
Mọi file khác không có trong repo sẽ bị xóa khi đồng bộ (rsync `--delete`).

---

## 1. Chuẩn bị máy Ubuntu (một lần)

```bash
ssh ptd@100.95.185.35

# Docker Engine + Compose plugin (>= 2.24) — nếu chưa có
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker ptd        # runner chạy bằng user ptd phải gọi được docker không cần sudo
sudo apt install -y rsync curl
# đăng xuất rồi ssh lại để nhóm docker có hiệu lực
docker compose version
```

`.env` production ở `~/toeic-ai-platform/.env` (tạo từ `env.example`, xem đầu file `docker-compose.prod.yml`):
`PUBLIC_BASE_URL`, `COOKIE_SECURE`, `PUBLIC_BIND` / `CF_TUNNEL_TOKEN` + `COMPOSE_PROFILES=tunnel`, và đổi các mật khẩu mặc định.

Thư mục `data/` (bank đề, media) không có trong git, chép từ máy Mac **một lần** qua Tailscale:

```bash
# chạy trên Mac, trong thư mục repo
rsync -avz --progress data/ ptd@100.95.185.35:~/toeic-ai-platform/data/
```

## 2. Cài self-hosted runner (một lần)

1. GitHub → repo `lexgo` → **Settings → Actions → Runners → New self-hosted runner** → chọn **Linux**, **x64**
   (máy ARM thì chọn ARM64).
2. Trên máy Ubuntu, chạy đúng các lệnh GitHub hiện ra ở mục *Download* (thư mục `~/actions-runner`, **không** đặt
   trong `~/toeic-ai-platform`).
3. Ở bước *Configure*, thêm label `lexgo-ubuntu` (workflow chọn runner theo label này):

   ```bash
   cd ~/actions-runner
   ./config.sh --url https://github.com/TanDuy274/lexgo --token <TOKEN_GITHUB_HIỆN_RA> \
     --name ubuntu-demo --labels lexgo-ubuntu --unattended
   ```

4. Cài thành service để tự chạy lại khi reboot:

   ```bash
   sudo ./svc.sh install ptd
   sudo ./svc.sh start
   sudo ./svc.sh status
   ```

   Trên trang Runners thấy runner `ubuntu-demo` trạng thái **Idle** là được.

> Nếu repo **public**: vào Settings → Actions → General, chọn *Require approval for all outside collaborators*.
> `.github/workflows/deploy.yml` không chạy cho pull request, nhưng nên chặn để không ai lợi dụng runner trên máy nhà.

## 3. Khôi phục dữ liệu (một lần)

Có sẵn `~/dump.sql` và `~/minio.tgz` trên server. Sau lần deploy đầu (bước 4, để có code + volume), chạy:

```bash
cd ~/toeic-ai-platform
bash scripts/deploy/restore-data.sh ~/dump.sql ~/minio.tgz
```

Script sẽ hỏi xác nhận, sao lưu DB hiện có vào `backups/`, ghi đè DB + MinIO, chạy `service-roles.sh`,
đổi URL media `http://localhost:9000` → `PUBLIC_BASE_URL` (nếu `.env` có) rồi bật lại toàn bộ stack.
Dump tạo bằng `pg_dump` dạng SQL hay `-Fc` đều được; `minio.tgz` là bản tar thư mục `/data` của container MinIO.

Tạo lại 2 file này từ máy Mac khi cần (ví dụ):

```bash
docker exec toeic_postgres pg_dump -U toeic -d toeic_db > dump.sql
docker run --rm -v toeic-ai-platform_minio_data:/data alpine tar czf - -C /data . > minio.tgz
scp dump.sql minio.tgz ptd@100.95.185.35:~
```

## 4. Deploy

- **Tự động:** merge PR / push vào `main`. Khi CI xanh, workflow **Deploy** chạy trên máy Ubuntu.
- **Chạy tay:** tab **Actions → Deploy → Run workflow** (chọn nhánh).
- **Ngay trên server (không qua GitHub):** `cd ~/toeic-ai-platform && bash scripts/deploy/deploy.sh`.

Biến tùy chọn của `deploy.sh`: `RUN_MIGRATIONS=0` (bỏ migration TypeORM), `DEPLOY_DIR`, `HEALTH_URL`.

Kiểm tra: `cat ~/toeic-ai-platform/.deployed` (commit đang chạy),
`docker compose -f docker-compose.yml -f docker-compose.prod.yml ps`, log job ở tab Actions.

Quay lại bản trước: `git revert` commit lỗi rồi push `main`, hoặc *Run workflow* trên nhánh/commit cũ.

## Sự cố thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| Job Deploy nằm *Queued* mãi | Runner offline: `sudo ~/actions-runner/svc.sh status`, xem `~/actions-runner/_diag/` |
| `permission denied ... docker.sock` | `sudo usermod -aG docker ptd` rồi `sudo ./svc.sh stop && sudo ./svc.sh start` |
| `thiếu .env` | Tạo `~/toeic-ai-platform/.env` (bước 1) |
| Service báo `permission denied for table` | `docker compose -f docker-compose.yml -f docker-compose.prod.yml exec postgres bash /opt/lexgo/service-roles.sh` |
| Ảnh / audio không tải được | Chạy lại `rewrite-media-urls.sql` với `old` = gốc URL cũ, `new` = `PUBLIC_BASE_URL` |
