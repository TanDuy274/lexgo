/**
 * Nạp kho tri thức RAG từ src/database/seeds/knowledge-base.json qua API content-svc
 * (server tự tạo vector bằng ai-svc). Khóa theo slug: chạy lại chỉ cập nhật mục đã có.
 *
 *   npm run seed:knowledge                 # nạp / cập nhật
 *   npm run seed:knowledge -- --prune      # và xóa mục không có slug (mục tạo tay / bộ cũ)
 *
 * Cần stack đang chạy. API mặc định qua Traefik nội bộ: http://localhost:8000/content-svc.
 */
import * as fs from 'fs';
import * as path from 'path';

const API = process.env.KB_API ?? 'http://localhost:8000/content-svc';
const PRUNE = process.argv.includes('--prune');
const FILE = path.join(__dirname, '../database/seeds/knowledge-base.json');

function internalSecret(): string {
  if (process.env.INTERNAL_SECRET) return process.env.INTERNAL_SECRET;
  const env = path.join(__dirname, '../../../../.env');
  const line = fs.existsSync(env)
    ? fs
        .readFileSync(env, 'utf-8')
        .split(/\r?\n/)
        .find((l) => l.startsWith('INTERNAL_SECRET='))
    : undefined;
  return line?.split('=')[1]?.trim() || 'lexgo-internal-secret-2026';
}

async function call(method: string, url: string, body?: unknown) {
  const res = await fetch(`${API}/internal/knowledge-base${url}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'x-internal-secret': internalSecret(),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok)
    throw new Error(`${method} ${url}: ${res.status} ${JSON.stringify(data)}`);
  return data;
}

async function run() {
  const { items } = JSON.parse(fs.readFileSync(FILE, 'utf-8')) as {
    items: ({ slug: string; title: string } & Record<string, unknown>)[];
  };
  let ok = 0;
  for (const { slug, ...item } of items) {
    // Mục trong file đã được nhóm duyệt → published (trừ khi file ghi status khác)
    await call('PUT', `/by-slug/${slug}`, { status: 'published', ...item });
    ok++;
    process.stdout.write(
      `\r  ${ok}/${items.length} ${item.title.slice(0, 60).padEnd(60)}`,
    );
  }
  console.log(`\n✅ Đã nạp / cập nhật ${ok} mục.`);
  if (PRUNE) {
    const all = (await call('GET', '')) as {
      id: string;
      slug: string | null;
      title: string;
    }[];
    for (const kb of all.filter((k) => !k.slug)) {
      await call('DELETE', `/${kb.id}`);
      console.log(`  xóa mục không có slug: ${kb.title}`);
    }
  }
}

run().catch((e: Error) => {
  console.error('❌', e.message);
  process.exit(1);
});
